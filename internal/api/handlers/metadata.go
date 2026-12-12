package handlers

import (
	"net/http"
	"strconv"

	"dashboard-syslogd-forti/internal/api/auth"
	"dashboard-syslogd-forti/internal/postgres"
)

// --- Sites ---

func (s *Server) handleListSites(w http.ResponseWriter, r *http.Request) {
	if s.deps.Meta == nil {
		writeErr(w, http.StatusServiceUnavailable, "internal", "metadata tidak tersedia")
		return
	}
	sites, err := s.deps.Meta.ListSites(r.Context())
	if err != nil {
		writeErr(w, 500, "internal", "gagal membaca sites")
		return
	}
	if sites == nil {
		sites = []postgres.Site{}
	}
	auth.WriteJSON(w, http.StatusOK, sites, nil)
}

func (s *Server) handleCreateSite(w http.ResponseWriter, r *http.Request) {
	var site postgres.Site
	if err := decodeBody(r, &site); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", "body tidak valid")
		return
	}
	if site.Code == "" || site.Name == "" {
		writeErr(w, http.StatusBadRequest, "validation", "code dan name wajib")
		return
	}
	if err := s.deps.Meta.CreateSite(r.Context(), &site); err != nil {
		writePGErr(w, err)
		return
	}
	auth.WriteJSON(w, http.StatusCreated, site, nil)
}

func (s *Server) handleUpdateSite(w http.ResponseWriter, r *http.Request) {
	id, err := parseIDParam(r, "id")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	var site postgres.Site
	if err := decodeBody(r, &site); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", "body tidak valid")
		return
	}
	site.ID = id
	if err := s.deps.Meta.UpdateSite(r.Context(), &site); err != nil {
		writePGErr(w, err)
		return
	}
	auth.WriteJSON(w, http.StatusOK, site, nil)
}

func (s *Server) handleDeleteSite(w http.ResponseWriter, r *http.Request) {
	id, err := parseIDParam(r, "id")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	if err := s.deps.Meta.DeleteSite(r.Context(), id); err != nil {
		writePGErr(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// --- HA Groups ---

func (s *Server) handleListHAGroups(w http.ResponseWriter, r *http.Request) {
	var siteID *int64
	if v := r.URL.Query().Get("site_id"); v != "" {
		n, err := strconv.ParseInt(v, 10, 64)
		if err != nil {
			writeErr(w, http.StatusBadRequest, "validation", "site_id harus bilangan")
			return
		}
		siteID = &n
	}
	groups, err := s.deps.Meta.ListHAGroups(r.Context(), siteID)
	if err != nil {
		writeErr(w, 500, "internal", "gagal membaca ha_groups")
		return
	}
	if groups == nil {
		groups = []postgres.HAGroup{}
	}
	auth.WriteJSON(w, http.StatusOK, groups, nil)
}

func (s *Server) handleCreateHAGroup(w http.ResponseWriter, r *http.Request) {
	var g postgres.HAGroup
	if err := decodeBody(r, &g); err != nil || g.SiteID == 0 || g.Name == "" {
		writeErr(w, http.StatusBadRequest, "validation", "site_id dan name wajib")
		return
	}
	if err := s.deps.Meta.CreateHAGroup(r.Context(), &g); err != nil {
		writePGErr(w, err)
		return
	}
	auth.WriteJSON(w, http.StatusCreated, g, nil)
}

func (s *Server) handleDeleteHAGroup(w http.ResponseWriter, r *http.Request) {
	id, err := parseIDParam(r, "id")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	if err := s.deps.Meta.DeleteHAGroup(r.Context(), id); err != nil {
		writePGErr(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// --- Devices (PG metadata + CH dim_devices aktif bila tersedia) ---

func (s *Server) handleListDevices(w http.ResponseWriter, r *http.Request) {
	metas, err := s.deps.Meta.ListDeviceMetadata(r.Context())
	if err != nil {
		writeErr(w, 500, "internal", "gagal membaca device_metadata")
		return
	}
	if metas == nil {
		metas = []postgres.DeviceMetadata{}
	}
	// Gabungkan status aktif dari ClickHouse bila terhubung (best-effort).
	active := map[string]bool{}
	if s.deps.CH != nil {
		ctx, cancel := qctx(r)
		defer cancel()
		if rows, err := s.deps.CH.Query(ctx, `SELECT devid, vd, toString(src_addr), toString(last_seen) FROM (
			SELECT devid, vd, argMax(src_addr, version) AS src_addr, argMax(last_seen, version) AS last_seen
			FROM dim_devices GROUP BY devid, vd)`); err == nil {
			for rows.Next() {
				var devid, vd, src, last string
				if err := rows.Scan(&devid, &vd, &src, &last); err == nil {
					active[devid+"\x00"+vd] = true
				}
			}
			rows.Close()
		}
	}
	out := make([]map[string]any, 0, len(metas))
	for _, m := range metas {
		out = append(out, map[string]any{
			"devid": m.DevID, "vd": m.VD, "site_id": m.SiteID, "ha_group_id": m.HAGroupID,
			"executive_label": m.ExecutiveLabel, "active_in_clickhouse": active[m.DevID+"\x00"+m.VD],
			"created_at": m.CreatedAt, "updated_at": m.UpdatedAt,
		})
	}
	auth.WriteJSON(w, http.StatusOK, out, nil)
}

func (s *Server) handleUpsertDevice(w http.ResponseWriter, r *http.Request) {
	var d postgres.DeviceMetadata
	if err := decodeBody(r, &d); err != nil || d.DevID == "" || d.VD == "" || d.SiteID == 0 {
		writeErr(w, http.StatusBadRequest, "validation", "devid, vd, site_id wajib")
		return
	}
	if err := s.deps.Meta.UpsertDeviceMetadata(r.Context(), &d); err != nil {
		writePGErr(w, err)
		return
	}
	auth.WriteJSON(w, http.StatusOK, d, nil)
}

func (s *Server) handleDeleteDevice(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	devid, vd := q.Get("devid"), q.Get("vd")
	if devid == "" || vd == "" {
		writeErr(w, http.StatusBadRequest, "validation", "query devid dan vd wajib")
		return
	}
	if err := s.deps.Meta.DeleteDeviceMetadata(r.Context(), devid, vd); err != nil {
		writePGErr(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// --- Interfaces ---

func (s *Server) handleListInterfaces(w http.ResponseWriter, r *http.Request) {
	wanOnly := r.URL.Query().Get("wan_only") == "true"
	ifaces, err := s.deps.Meta.ListInterfaceCapacities(r.Context(), wanOnly)
	if err != nil {
		writeErr(w, 500, "internal", "gagal membaca interface_capacities")
		return
	}
	if ifaces == nil {
		ifaces = []postgres.InterfaceCapacity{}
	}
	auth.WriteJSON(w, http.StatusOK, ifaces, nil)
}

func (s *Server) handleUpsertInterface(w http.ResponseWriter, r *http.Request) {
	var c postgres.InterfaceCapacity
	if err := decodeBody(r, &c); err != nil || c.DevID == "" || c.VD == "" || c.InterfaceName == "" || c.CapacityMbps <= 0 {
		writeErr(w, http.StatusBadRequest, "validation", "devid, vd, interface_name, capacity_mbps (>0) wajib")
		return
	}
	if err := s.deps.Meta.UpsertInterfaceCapacity(r.Context(), &c); err != nil {
		writePGErr(w, err)
		return
	}
	auth.WriteJSON(w, http.StatusOK, c, nil)
}

func (s *Server) handleDeleteInterface(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	devid, vd, iface := q.Get("devid"), q.Get("vd"), q.Get("interface_name")
	if devid == "" || vd == "" || iface == "" {
		writeErr(w, http.StatusBadRequest, "validation", "query devid, vd, interface_name wajib")
		return
	}
	if err := s.deps.Meta.DeleteInterfaceCapacity(r.Context(), devid, vd, iface); err != nil {
		writePGErr(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// --- Alert rules ---

func (s *Server) handleListAlertRules(w http.ResponseWriter, r *http.Request) {
	rules, err := s.deps.Meta.ListAlertRules(r.Context())
	if err != nil {
		writeErr(w, 500, "internal", "gagal membaca alert_rules")
		return
	}
	if rules == nil {
		rules = []postgres.AlertRule{}
	}
	auth.WriteJSON(w, http.StatusOK, rules, nil)
}

func (s *Server) handleCreateAlertRule(w http.ResponseWriter, r *http.Request) {
	var a postgres.AlertRule
	if err := decodeBody(r, &a); err != nil || a.Name == "" || a.Module == "" || a.Severity == "" {
		writeErr(w, http.StatusBadRequest, "validation", "name, module, severity wajib")
		return
	}
	if c := claims(r); c != nil {
		a.CreatedBy = &c.UserID
	}
	if err := s.deps.Meta.CreateAlertRule(r.Context(), &a); err != nil {
		writePGErr(w, err)
		return
	}
	auth.WriteJSON(w, http.StatusCreated, a, nil)
}

func (s *Server) handleUpdateAlertRule(w http.ResponseWriter, r *http.Request) {
	id, err := parseIDParam(r, "id")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	var a postgres.AlertRule
	if err := decodeBody(r, &a); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", "body tidak valid")
		return
	}
	a.ID = id
	if err := s.deps.Meta.UpdateAlertRule(r.Context(), &a); err != nil {
		writePGErr(w, err)
		return
	}
	auth.WriteJSON(w, http.StatusOK, a, nil)
}

func (s *Server) handleDeleteAlertRule(w http.ResponseWriter, r *http.Request) {
	id, err := parseIDParam(r, "id")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	if err := s.deps.Meta.DeleteAlertRule(r.Context(), id); err != nil {
		writePGErr(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
