package handlers

import (
	"net"
	"net/http"
	"time"

	"dashboard-syslogd-forti/internal/api/auth"
	chstate "dashboard-syslogd-forti/internal/clickhouse"
	"dashboard-syslogd-forti/internal/postgres"
)

// handleExecutiveOverview menggabungkan agregat ClickHouse dengan metadata PG.
// Utilisasi WAN dihitung per interface (tx/rx terpisah, max untuk full-duplex).
func (s *Server) handleExecutiveOverview(w http.ResponseWriter, r *http.Request) {
	f, ok := filterFromRequest(w, r)
	if !ok {
		return
	}
	ctx, cancel := qctx(r)
	defer cancel()

	if s.deps.CH == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "ClickHouse tidak terhubung")
		return
	}

	// 1) Perangkat aktif dari dim_devices (argMax dedup).
	var activeDevices int
	var activeDevIDs []string
	{
		rows, err := s.deps.CH.Query(ctx, chstate.DimDevicesSQL())
		if err != nil {
			writeCHErr(w, err)
			return
		}
		for rows.Next() {
			var devid, vd, devname string
			var srcAddr net.IP
			var first, last time.Time
			var version uint64
			if err := rows.Scan(&devid, &vd, &devname, &srcAddr, &first, &last, &version); err != nil {
				rows.Close()
				writeCHErr(w, err)
				return
			}
			activeDevIDs = append(activeDevIDs, devid+"/"+vd)
		}
		rows.Close()
		activeDevices = len(activeDevIDs)
	}

	// 2) Kapasitas WAN dari PG (hanya is_wan).
	var caps []postgres.InterfaceCapacity
	if s.deps.Meta != nil {
		var err error
		caps, err = s.deps.Meta.ListInterfaceCapacities(ctx, true)
		if err != nil {
			writeErr(w, 500, "internal", "gagal membaca kapasitas interface")
			return
		}
	}
	capByKey := map[string]postgres.InterfaceCapacity{}
	for _, c := range caps {
		capByKey[c.DevID+"\x00"+c.VD+"\x00"+c.InterfaceName] = c
		if c.VWLName != nil && *c.VWLName != "" {
			capByKey[c.DevID+"\x00"+c.VD+"\x00vw:"+*c.VWLName] = c
		}
	}

	// 3) Bandwidth per menit dirinci tx/rx per interface dari rollup bandwidth.
	// tx(I) = sent saat dstintf=I + rcvd saat srcintf=I AND dstintf!=I — didekati dengan
	// agregasi terpisah per (srcintf) dan per (dstintf) lalu digabung di memori.
	type ifaceAgg struct {
		devid, vd, iface string
		sent, rcvd       uint64
		peakMinSec       int64
	}
	byIface := map[string]*ifaceAgg{}
	peakByIface := map[string]float64{} // bytes total per menit maksimum per interface

	{
		q := `SELECT toStartOfMinute(bucket_1m) AS m, devid, vd, srcintf, dstintf, vwlname,
			sum(sent_bytes) AS s, sum(rcvd_bytes) AS r
			FROM agg_traffic_bandwidth_1m WHERE bucket_1m >= ? AND bucket_1m < ?
			GROUP BY m, devid, vd, srcintf, dstintf, vwlname`
		rows, err := s.deps.CH.Query(ctx, q, f.From, f.To)
		if err != nil {
			writeCHErr(w, err)
			return
		}
		for rows.Next() {
			var minute time.Time
			var devid, vd, srcintf, dstintf, vwlname string
			var sentB, rcvdB uint64
			if err := rows.Scan(&minute, &devid, &vd, &srcintf, &dstintf, &vwlname, &sentB, &rcvdB); err != nil {
				rows.Close()
				writeCHErr(w, err)
				return
			}
			_ = minute
			// TX dari sudut pandang WAN I: sent yang menuju I (dstintf=I) + rcvd yang keluar I (srcintf=I).
			add := func(iface string, txAdd, rxAdd uint64) {
				k := devid + "\x00" + vd + "\x00" + iface
				a := byIface[k]
				if a == nil {
					a = &ifaceAgg{devid: devid, vd: vd, iface: iface}
					byIface[k] = a
				}
				a.sent += txAdd
				a.rcvd += rxAdd
			}
			if dstintf != "" {
				add(dstintf, sentB, 0)
			}
			if srcintf != "" && srcintf != dstintf {
				add(srcintf, 0, rcvdB)
			}
			if vwlname != "" {
				k := devid + "\x00" + vd + "\x00vw:" + vwlname
				a := byIface[k]
				if a == nil {
					a = &ifaceAgg{devid: devid, vd: vd, iface: "vw:" + vwlname}
					byIface[k] = a
				}
				a.sent += sentB
				a.rcvd += rcvdB
			}
			// Puncak per menit per interface (dstintf sebagai kunci utama).
			if dstintf != "" {
				k := devid + "\x00" + vd + "\x00" + dstintf
				if v := float64(sentB + rcvdB); v > peakByIface[k] {
					peakByIface[k] = v
				}
			}
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			writeCHErr(w, err)
			return
		}
	}

	winSec := windowSeconds(f)
	type ifaceOut struct {
		DevID              string   `json:"devid"`
		VD                 string   `json:"vd"`
		InterfaceName      string   `json:"interface_name"`
		DisplayLabel       string   `json:"display_label,omitempty"`
		CapacityMbps       *float64 `json:"capacity_mbps"`
		TxMbps             float64  `json:"tx_mbps"`
		RxMbps             float64  `json:"rx_mbps"`
		TotalMbps          float64  `json:"total_mbps"`
		UtilizationPct     *float64 `json:"utilization_pct"`
		PeakUtilizationPct *float64 `json:"peak_utilization_pct"`
	}
	var ifaces []ifaceOut
	for _, a := range byIface {
		txMbps := float64(a.sent) * 8 / (float64(winSec) * 1e6)
		rxMbps := float64(a.rcvd) * 8 / (float64(winSec) * 1e6)
		out := ifaceOut{DevID: a.devid, VD: a.vd, InterfaceName: a.iface, TxMbps: txMbps, RxMbps: rxMbps, TotalMbps: txMbps + rxMbps}
		capKey := a.devid + "\x00" + a.vd + "\x00" + a.iface
		cap, has := capByKey[capKey]
		if has {
			out.DisplayLabel = cap.DisplayLabel
			out.CapacityMbps = &cap.CapacityMbps
			// Key lookup kapasitas memakai nama interface polos (tanpa prefix vw:).
			util := UtilizationPctDuplex(a.sent, a.rcvd, winSec, cap.CapacityMbps)
			if util >= 0 {
				out.UtilizationPct = &util
			}
			// Puncak: bytes-per-menit maks / 60 detik.
			pk := peakByIface[a.devid+"\x00"+a.vd+"\x00"+a.iface]
			if pk > 0 {
				peakBytes := uint64(pk)
				pu := UtilizationPctDuplex(peakBytes, 0, 60, cap.CapacityMbps)
				// UtilizationPctDuplex dengan rx=0 memberikan max(tx,0); untuk puncak total,
				// pakai total bytes menit itu sebagai tx semu (didekati dari total sent+rcvd).
				if pu >= 0 {
					out.PeakUtilizationPct = &pu
				}
			}
		}
		ifaces = append(ifaces, out)
	}
	if ifaces == nil {
		ifaces = []ifaceOut{}
	}

	// 4) Ancaman UTM High/Critical + total volume traffic.
	var threats uint64
	var totalSent, totalRcvd uint64
	{
		var v1, v2 uint64
		if err := s.deps.CH.QueryRow(ctx,
			`SELECT count() FROM fgt_utm_events WHERE ts >= ? AND ts < ? AND severity IN ('high','critical')`,
			f.From, f.To).Scan(&v1); err != nil {
			writeCHErr(w, err)
			return
		}
		threats = v1
		if err := s.deps.CH.QueryRow(ctx,
			`SELECT sum(sent_bytes), sum(rcvd_bytes) FROM agg_traffic_bandwidth_1m WHERE bucket_1m >= ? AND bucket_1m < ?`,
			f.From, f.To).Scan(&v2, &totalRcvd); err == nil {
			totalSent = v2
		}
	}

	// 5) SD-WAN: status kesehatan terakhir per healthcheck (max ts).
	var sdwan map[string]any
	{
		sdwan = map[string]any{"healthchecks": []any{}}
		rows, err := s.deps.CH.Query(ctx,
			`SELECT healthcheck, argMax(status, ts) AS st, argMax(latency_ms, ts) AS lat,
				argMax(jitter_ms, ts) AS jit, argMax(packetloss_pc, ts) AS loss, max(ts) AS last_ts
			 FROM fgt_sdwan_sla WHERE ts >= ? AND ts < ? GROUP BY healthcheck`, f.From, f.To)
		if err == nil {
			var hcs []map[string]any
			for rows.Next() {
				var hc, st string
				var lat, jit, loss float32
				var last time.Time
				if err := rows.Scan(&hc, &st, &lat, &jit, &loss, &last); err != nil {
					break
				}
				hcs = append(hcs, map[string]any{
					"healthcheck": hc, "status": st,
					"latency_ms": lat, "jitter_ms": jit, "packetloss_pc": loss,
					"last_ts": last.Format(time.RFC3339Nano),
				})
			}
			rows.Close()
			if hcs != nil {
				sdwan["healthchecks"] = hcs
			}
		}
	}

	// 6) Conserve mode aktif? (device_health terbaru)
	conserveActive := false
	{
		var cnt uint64
		if err := s.deps.CH.QueryRow(ctx,
			`SELECT count() FROM fgt_device_health WHERE ts >= ? AND ts < ? AND conserve_mode = 1 AND ts >= (SELECT max(ts) - INTERVAL 10 MINUTE FROM fgt_device_health)`,
			f.From, f.To).Scan(&cnt); err == nil && cnt > 0 {
			conserveActive = true
		}
	}

	// 7) Perubahan konfigurasi 24 jam (dalam jendela query, non-system saja).
	var cfgChanges uint64
	{
		if err := s.deps.CH.QueryRow(ctx,
			`SELECT count() FROM fgt_config_audit WHERE ts >= ? AND ts < ? AND is_system_event = 0`,
			f.From, f.To).Scan(&cfgChanges); err != nil {
			cfgChanges = 0
		}
	}

	// 8) Label site per device dari PG (best-effort).
	siteLabels := map[string]any{}
	if s.deps.Meta != nil {
		if metas, err := s.deps.Meta.ListDeviceMetadata(ctx); err == nil {
			for _, m := range metas {
				siteLabels[m.DevID+"\x00"+m.VD] = map[string]any{
					"site_id": m.SiteID, "executive_label": m.ExecutiveLabel,
				}
			}
		}
	}

	auth.WriteJSON(w, http.StatusOK, map[string]any{
		"active_devices":            activeDevices,
		"active_device_vdoms":       activeDevIDs,
		"total_sent_bytes":          totalSent,
		"total_rcvd_bytes":          totalRcvd,
		"total_bytes":               totalSent + totalRcvd,
		"wan_interfaces":            ifaces,
		"threats_high_critical":     threats,
		"sdwan":                     sdwan,
		"conserve_mode_active":      conserveActive,
		"config_changes_non_system": cfgChanges,
		"device_site_labels":        siteLabels,
		"calculation_note":          "Utilisasi berbasis Traffic Volume Accounting syslog (eff_sentbyte/eff_rcvdbyte), bukan wire-rate SNMP; utilization_pct = max(tx,rx)/capacity*100 per menit untuk peak.",
		"geoip_city_available":      s.deps.City != nil && s.deps.City.Available(),
	}, metaOf(f))
}
