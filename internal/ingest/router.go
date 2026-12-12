package ingest

import (
	"strings"
	"time"

	"dashboard-syslogd-forti/internal/clickhouse"
	"dashboard-syslogd-forti/internal/syslog"
)

// Route menentukan tabel modul tujuan untuk satu Record (selain fgt_logs_raw
// yang selalu disertakan). Semua log valid masuk fgt_logs_raw; MV hanya
// menyaring type='traffic' sehingga tidak ada double-count (A1).
//
// Aturan (persis prompt Fase 2):
//   - type=utm                                             -> fgt_utm_events
//   - type=event, subtype=system, logid=0100040704        -> fgt_device_health
//   - type=event, subtype=system, conserve enter/exit     -> fgt_device_health
//   - type=event, subtype in (vpn,user)                   -> fgt_vpn_auth_events
//   - type=event, subtype=sdwan                           -> fgt_sdwan_sla
//   - logid config audit 0100044544..0100044548           -> fgt_config_audit
//
// Lihat juga PrepareConfigAudit untuk pengisian field audit.
func Route(r *syslog.Record) []string {
	tables := []string{clickhouse.TableLogsRaw}
	switch {
	case r.Type == "utm":
		tables = append(tables, clickhouse.TableUTMEvents)
	case syslog.IsConfigAudit(r.LogID):
		tables = append(tables, clickhouse.TableConfigAudit)
	case isDeviceHealth(r):
		tables = append(tables, clickhouse.TableDeviceHealth)
	case r.Type == "event" && (r.Subtype == "vpn" || r.Subtype == "user"):
		tables = append(tables, clickhouse.TableVPNAuthEvents)
	case r.Type == "event" && r.Subtype == "sdwan":
		tables = append(tables, clickhouse.TableSDWANSLA)
	}
	return tables
}

func isDeviceHealth(r *syslog.Record) bool {
	if r.Type != "event" || r.Subtype != "system" {
		return false
	}
	if r.LogID == "0100040704" { // perf-stat (sumber CPS valid)
		return true
	}
	if ev, _ := syslog.IsCLIConserveEvent(r.LogID); ev { // 0100022011/12transisi conserve
		return true
	}
	return false
}

// PrepareConfigAudit mengisi field fgt_config_audit dari Record:
// parse cfgattr, tentukan cfgattr_parse_ok + changes.*, is_system_event,
// dan consume-mode transisi untuk device_health.
// Memanggil ini pada event non-config tidak berbahaya (no-op bila bukan audit),
// tetapi worker hanya memanggilnya untuk logid config audit.
func PrepareConfigAudit(r *syslog.Record) {
	if !syslog.IsConfigAudit(r.LogID) && r.CfgAttrRaw == "" {
		return
	}
	parsed, ok := syslog.ParseCfgAttr(r.CfgAttrRaw)
	r.CfgAttrParsed = parsed
	r.CfgAttrParseOK = ok
	if ok {
		r.ChangesAttr = parsed.Attr
		r.ChangesOldVal = parsed.Old
		r.ChangesNewVal = parsed.New
	} else {
		r.ChangesAttr = []string{}
		r.ChangesOldVal = []string{}
		r.ChangesNewVal = []string{}
	}
	r.IsSystemEvent = r.ComputeIsSystemEvent()

	// Transisi conserve mode FortiOS -> device_health.conserve_mode.
	if _, enter := syslog.IsCLIConserveEvent(r.LogID); r.LogID == "0100022011" || r.LogID == "0100022012" {
		r.ConserveMode = enter
	}
}

// cfgAttrValue mengembalikan nilai NEW untuk atribut bernama attr (atau "").
func cfgAttrValue(parsed syslog.CfgAttr, attr string) (string, bool) {
	for i, a := range parsed.Attr {
		if a == attr && i < len(parsed.New) {
			return parsed.New[i], true
		}
	}
	return "", false
}

// DimPolicyFromConfig menghasilkan baris dim_firewall_policies bila
// cfgpath == "firewall.policy" (sinkronisasi state pasif, A4).
// policyname/srcintf/dstintf/status diambil dari nilai NEW cfgattr bila hadir.
// is_deleted=1 bila action delete/Delete.
func DimPolicyFromConfig(r *syslog.Record) (clickhouse.DimPolicyRow, bool) {
	if r.CfgPath != "firewall.policy" {
		return clickhouse.DimPolicyRow{}, false
	}
	parsed := r.CfgAttrParsed
	policyID := parsePolicyID(r.CfgObj, parsed)
	name, _ := cfgAttrValue(parsed, "name")
	srcIntf, _ := cfgAttrValue(parsed, "srcintf")
	dstIntf, _ := cfgAttrValue(parsed, "dstintf")
	status, _ := cfgAttrValue(parsed, "status")

	isDeleted := strings.EqualFold(strings.TrimSpace(r.Action), "delete")
	version := uint64(r.IngestTS.UnixNano())
	if version == 0 {
		version = uint64(time.Now().UnixNano())
	}
	return clickhouse.DimPolicyRow{
		DevID: r.DevID, VD: r.VD,
		PolicyID: policyID, PolUUID: r.PolUUID,
		PolicyName: name, SrcIntf: srcIntf, DstIntf: dstIntf,
		Status: status, IsDeleted: isDeleted,
		UpdatedBy: r.AdminUser, UpdatedAt: r.IngestTS, Version: version,
	}, true
}
