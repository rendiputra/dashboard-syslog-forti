package handlers

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/ClickHouse/clickhouse-go/v2/lib/driver"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"dashboard-syslogd-forti/internal/api/auth"
	chstate "dashboard-syslogd-forti/internal/clickhouse"
	"dashboard-syslogd-forti/internal/config"
	"dashboard-syslogd-forti/internal/geoip"
	"dashboard-syslogd-forti/internal/postgres"
)

// UserService adalah subset kebutuhan handler auth/admin (diimplementasikan Pool & fake).
type UserService interface {
	GetUserByUsername(ctx context.Context, username string) (*postgres.User, error)
	CreateUser(ctx context.Context, u *postgres.User) error
	UpdateUser(ctx context.Context, u *postgres.User) error
	DeleteUser(ctx context.Context, id int64) error
	ListUsers(ctx context.Context) ([]postgres.User, error)
	CountUsers(ctx context.Context) (int64, error)
	UpdateUserPassword(ctx context.Context, id int64, hash string) error
}

// MetadataService adalah subset CRUD metadata.
type MetadataService interface {
	ListSites(ctx context.Context) ([]postgres.Site, error)
	GetSite(ctx context.Context, id int64) (*postgres.Site, error)
	CreateSite(ctx context.Context, s *postgres.Site) error
	UpdateSite(ctx context.Context, s *postgres.Site) error
	DeleteSite(ctx context.Context, id int64) error
	ListHAGroups(ctx context.Context, siteID *int64) ([]postgres.HAGroup, error)
	CreateHAGroup(ctx context.Context, g *postgres.HAGroup) error
	DeleteHAGroup(ctx context.Context, id int64) error
	ListDeviceMetadata(ctx context.Context) ([]postgres.DeviceMetadata, error)
	UpsertDeviceMetadata(ctx context.Context, d *postgres.DeviceMetadata) error
	DeleteDeviceMetadata(ctx context.Context, devid, vd string) error
	ListInterfaceCapacities(ctx context.Context, wanOnly bool) ([]postgres.InterfaceCapacity, error)
	UpsertInterfaceCapacity(ctx context.Context, c *postgres.InterfaceCapacity) error
	DeleteInterfaceCapacity(ctx context.Context, devid, vd, iface string) error
	ListAlertRules(ctx context.Context) ([]postgres.AlertRule, error)
	GetAlertRule(ctx context.Context, id int64) (*postgres.AlertRule, error)
	CreateAlertRule(ctx context.Context, a *postgres.AlertRule) error
	UpdateAlertRule(ctx context.Context, a *postgres.AlertRule) error
	DeleteAlertRule(ctx context.Context, id int64) error
}

// AuditService mencatat + membaca audit aksi aplikasi.
type AuditService interface {
	LogAudit(ctx context.Context, row postgres.AuditRow) error
	ListAudit(ctx context.Context, limit int) ([]postgres.AuditRow, error)
}

// CHQuerier adalah subset koneksi ClickHouse untuk query baca.
type CHQuerier interface {
	Query(ctx context.Context, query string, args ...any) (driver.Rows, error)
	Ping(ctx context.Context) error
	QueryRow(ctx context.Context, query string, args ...any) driver.Row
}

// ServerDeps adalah dependensi router.
type ServerDeps struct {
	Config  *config.APIConfig
	JWT     *auth.Service
	Users   UserService
	Meta    MetadataService
	Audit   AuditService
	CH      CHQuerier
	City    *geoip.CityReader
	Version string
}

// Server adalah HTTP server fgt-api.
type Server struct {
	deps ServerDeps
	r    chi.Router
}

// NewServer merakit router dengan semua rute Fase 3.
func NewServer(deps ServerDeps) *Server {
	s := &Server{deps: deps}
	s.r = s.buildRouter()
	return s
}

// Router mengembalikan handler HTTP server.
func (s *Server) Router() http.Handler { return s.r }

// Routes mengembalikan daftar rute terdaftar (method + pattern) untuk test OpenAPI.
func (s *Server) Routes() []string {
	var out []string
	_ = chi.Walk(s.r, func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		out = append(out, method+" "+route)
		return nil
	})
	return out
}

func (s *Server) buildRouter() chi.Router {
	r := chi.NewRouter()
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(s.corsMiddleware)
	r.Use(s.timeoutMiddleware)

	r.Get("/api/v1/healthz", s.handleHealthz)
	r.Get("/api/v1/readyz", s.handleReadyz)

	// Publik (hanya login)
	r.Post("/api/v1/auth/login", s.handleLogin)

	// Terproteksi JWT
	r.Group(func(pr chi.Router) {
		pr.Use(auth.RequireAuth(s.deps.JWT))
		pr.Use(s.auditMutationMiddleware)

		pr.Get("/api/v1/auth/me", s.handleMe)

		// Executive + semua role baca umum
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/executive/overview", s.handleExecutiveOverview)

		// Modul 1 Traffic (ringkas untuk executive; detail forensik engineer+)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/traffic/bandwidth", s.handleBandwidth)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/traffic/destinations", s.handleDestinations)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/traffic/services", s.handleServices)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/traffic/talkers", s.handleTalkers)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/traffic/sankey", s.handleSankey)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/traffic/policies", s.handlePolicies)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer)).
			Get("/api/v1/traffic/endpoint-trace", s.handleEndpointTrace)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer)).
			Get("/api/v1/traffic/raw-search", s.handleRawSearch)

		// Modul 2 Security
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/security/summary", s.handleUTMSummary)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/security/timeline", s.handleUTMTimeline)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/security/top-dhost", s.handleUTMTopDhost)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/security/countries", s.handleUTMCountries)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/security/attack-map", s.handleUTMAttackMap)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer)).
			Get("/api/v1/security/events", s.handleUTMEvents)

		// Modul 3 VPN
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/vpn/summary", s.handleVPNSummary)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/vpn/brute-force", s.handleVPNBruteForce)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer)).
			Get("/api/v1/vpn/events", s.handleVPNEvents)

		// Modul 4 SD-WAN
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/sdwan/series", s.handleSDWANSeries)

		// Modul 5 System
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/system/health", s.handleHealth)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer)).
			Get("/api/v1/system/clock-skew", s.handleClockSkew)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/system/config-audit", s.handleConfigAuditList)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer)).
			Get("/api/v1/system/config-audit/detail", s.handleConfigAuditDetail)

		// Metadata baca (semua role)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/metadata/sites", s.handleListSites)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/metadata/ha-groups", s.handleListHAGroups)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/metadata/devices", s.handleListDevices)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/metadata/interfaces", s.handleListInterfaces)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer, auth.RoleExecutive)).
			Get("/api/v1/alerts/rules", s.handleListAlertRules)

		// Metadata tulis (admin)
		pr.With(auth.RequireRole(auth.RoleAdmin)).
			Post("/api/v1/metadata/sites", s.handleCreateSite)
		pr.With(auth.RequireRole(auth.RoleAdmin)).
			Put("/api/v1/metadata/sites/{id}", s.handleUpdateSite)
		pr.With(auth.RequireRole(auth.RoleAdmin)).
			Delete("/api/v1/metadata/sites/{id}", s.handleDeleteSite)
		pr.With(auth.RequireRole(auth.RoleAdmin)).
			Post("/api/v1/metadata/ha-groups", s.handleCreateHAGroup)
		pr.With(auth.RequireRole(auth.RoleAdmin)).
			Delete("/api/v1/metadata/ha-groups/{id}", s.handleDeleteHAGroup)
		pr.With(auth.RequireRole(auth.RoleAdmin)).
			Put("/api/v1/metadata/devices", s.handleUpsertDevice)
		pr.With(auth.RequireRole(auth.RoleAdmin)).
			Delete("/api/v1/metadata/devices", s.handleDeleteDevice)
		pr.With(auth.RequireRole(auth.RoleAdmin)).
			Put("/api/v1/metadata/interfaces", s.handleUpsertInterface)
		pr.With(auth.RequireRole(auth.RoleAdmin)).
			Delete("/api/v1/metadata/interfaces", s.handleDeleteInterface)

		// Alerts tulis (engineer + admin)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer)).
			Post("/api/v1/alerts/rules", s.handleCreateAlertRule)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer)).
			Put("/api/v1/alerts/rules/{id}", s.handleUpdateAlertRule)
		pr.With(auth.RequireRole(auth.RoleAdmin, auth.RoleNetworkEngineer)).
			Delete("/api/v1/alerts/rules/{id}", s.handleDeleteAlertRule)

		// Admin users + audit log
		pr.With(auth.RequireRole(auth.RoleAdmin)).
			Get("/api/v1/admin/users", s.handleListUsers)
		pr.With(auth.RequireRole(auth.RoleAdmin)).
			Post("/api/v1/admin/users", s.handleCreateUser)
		pr.With(auth.RequireRole(auth.RoleAdmin)).
			Put("/api/v1/admin/users/{id}", s.handleUpdateUser)
		pr.With(auth.RequireRole(auth.RoleAdmin)).
			Delete("/api/v1/admin/users/{id}", s.handleDeleteUser)
		pr.With(auth.RequireRole(auth.RoleAdmin)).
			Get("/api/v1/admin/audit-log", s.handleListAudit)
	})
	return r
}

func (s *Server) corsMiddleware(next http.Handler) http.Handler {
	allowed := map[string]bool{}
	for _, o := range s.deps.Config.CORSOrigins {
		allowed[o] = true
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" && allowed[origin] {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Authorization,Content-Type")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) timeoutMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), chstate.QueryTimeout)
		defer cancel()
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// auditMutationMiddleware mencatat setiap mutasi (POST/PUT/PATCH/DELETE) sukses ke audit_app_actions.
// Kegagalan audit hanya di-log (tidak menggagalkan respons), tetapi dicatat sebagai error.
func (s *Server) auditMutationMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet || r.Method == http.MethodHead {
			next.ServeHTTP(w, r)
			return
		}
		rec := &statusRecorder{ResponseWriter: w, status: 200}
		next.ServeHTTP(rec, r)
		if rec.status >= 200 && rec.status < 300 && s.deps.Audit != nil {
			claims := auth.ClaimsFromContext(r.Context())
			var uid *int64
			if claims != nil {
				uid = &claims.UserID
			}
			row := postgres.AuditRow{
				UserID: uid,
				Action: r.Method + " " + r.URL.Path,
				IP:     auth.ClientIP(r),
			}
			// Target dari path param bila ada (id/devid).
			if id := chi.URLParam(r, "id"); id != "" {
				row.TargetID = id
			}
			row.TargetType = targetTypeFromPath(r.URL.Path)
			ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
			defer cancel()
			if err := s.deps.Audit.LogAudit(ctx, row); err != nil {
				slog.Error("gagal mencatat audit aksi", "path", r.URL.Path, "error", err)
			}
		}
	})
}

func targetTypeFromPath(p string) string {
	// /api/v1/{group}/... -> group sebagai target_type berjenis resource kasar.
	parts := strings.Split(strings.Trim(p, "/"), "/")
	if len(parts) >= 3 {
		return parts[2]
	}
	return ""
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (s *statusRecorder) WriteHeader(code int) {
	s.status = code
	s.ResponseWriter.WriteHeader(code)
}

func (s *Server) handleHealthz(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"status": "ok", "version": s.deps.Version})
}

func (s *Server) handleReadyz(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	okCH, okPG := true, true
	if s.deps.CH != nil {
		if err := s.deps.CH.Ping(ctx); err != nil {
			okCH = false
		}
	}
	// PG readiness via Users.CountUsers sebagai probe ringan bila tersedia.
	if s.deps.Users != nil {
		if _, err := s.deps.Users.CountUsers(ctx); err != nil {
			okPG = false
		}
	}
	w.Header().Set("Content-Type", "application/json")
	if !okCH || !okPG {
		w.WriteHeader(http.StatusServiceUnavailable)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"status": "not_ready", "clickhouse": okCH, "postgres": okPG,
		})
		return
	}
	_ = json.NewEncoder(w).Encode(map[string]any{
		"status": "ready", "clickhouse": true, "postgres": true,
	})
}
