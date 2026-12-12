package handlers

import (
	"net/http"
	"strconv"

	"dashboard-syslogd-forti/internal/api/auth"
	"dashboard-syslogd-forti/internal/postgres"
)

type loginRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	var req loginRequest
	if err := decodeBody(r, &req); err != nil || req.Username == "" || req.Password == "" {
		writeErr(w, http.StatusBadRequest, "validation", "username dan password wajib")
		return
	}
	user, err := s.deps.Users.GetUserByUsername(r.Context(), req.Username)
	if err != nil || user == nil || !user.IsActive || !auth.VerifyPassword(user.PasswordHash, req.Password) {
		writeErr(w, http.StatusUnauthorized, "unauthorized", "username atau password salah")
		return
	}
	token, err := s.deps.JWT.Issue(user.ID, user.Username, user.Role)
	if err != nil {
		writeErr(w, 500, "internal", "gagal menerbitkan token")
		return
	}
	auth.WriteJSON(w, http.StatusOK, map[string]any{
		"token": token, "token_type": "Bearer",
		"user": map[string]any{"id": user.ID, "username": user.Username, "role": user.Role},
	}, nil)
}

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	c := claims(r)
	if c == nil {
		writeErr(w, http.StatusUnauthorized, "unauthorized", "belum terotentikasi")
		return
	}
	auth.WriteJSON(w, http.StatusOK, map[string]any{
		"id": c.UserID, "username": c.Username, "role": c.Role,
	}, nil)
}

// --- Admin users ---

type createUserRequest struct {
	Username    string `json:"username"`
	Password    string `json:"password"`
	Role        string `json:"role"`
	DisplayName string `json:"display_name"`
	IsActive    *bool  `json:"is_active"`
}

func (s *Server) handleListUsers(w http.ResponseWriter, r *http.Request) {
	users, err := s.deps.Users.ListUsers(r.Context())
	if err != nil {
		writeErr(w, 500, "internal", "gagal membaca users")
		return
	}
	// PasswordHash sudah json:"-" sehingga aman; tetap ditegaskan eksplisit di sini.
	for i := range users {
		users[i].PasswordHash = ""
	}
	if users == nil {
		users = []postgres.User{}
	}
	auth.WriteJSON(w, http.StatusOK, users, nil)
}

func (s *Server) handleCreateUser(w http.ResponseWriter, r *http.Request) {
	var req createUserRequest
	if err := decodeBody(r, &req); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", "body tidak valid")
		return
	}
	if req.Username == "" || req.Password == "" || req.Role == "" {
		writeErr(w, http.StatusBadRequest, "validation", "username, password, role wajib")
		return
	}
	if req.Role != postgres.RoleAdmin && req.Role != postgres.RoleNetworkEngineer && req.Role != postgres.RoleExecutive {
		writeErr(w, http.StatusBadRequest, "validation", "role tidak valid")
		return
	}
	hash, err := auth.HashPassword(req.Password)
	if err != nil {
		writeErr(w, 500, "internal", "hashing gagal")
		return
	}
	active := true
	if req.IsActive != nil {
		active = *req.IsActive
	}
	u := &postgres.User{Username: req.Username, PasswordHash: hash, Role: req.Role, DisplayName: req.DisplayName, IsActive: active}
	if err := s.deps.Users.CreateUser(r.Context(), u); err != nil {
		writePGErr(w, err)
		return
	}
	u.PasswordHash = ""
	auth.WriteJSON(w, http.StatusCreated, u, nil)
}

type updateUserRequest struct {
	Username    string `json:"username"`
	Role        string `json:"role"`
	DisplayName string `json:"display_name"`
	IsActive    *bool  `json:"is_active"`
	Password    string `json:"password,omitempty"` // bila terisi, ganti hash
}

func (s *Server) handleUpdateUser(w http.ResponseWriter, r *http.Request) {
	id, err := parseIDParam(r, "id")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	var req updateUserRequest
	if err := decodeBody(r, &req); err != nil {
		writeErr(w, http.StatusBadRequest, "validation", "body tidak valid")
		return
	}
	u := &postgres.User{ID: id, Username: req.Username, Role: req.Role, DisplayName: req.DisplayName, IsActive: true}
	if req.IsActive != nil {
		u.IsActive = *req.IsActive
	}
	if err := s.deps.Users.UpdateUser(r.Context(), u); err != nil {
		writePGErr(w, err)
		return
	}
	if req.Password != "" {
		hash, err := auth.HashPassword(req.Password)
		if err != nil {
			writeErr(w, 500, "internal", "hashing gagal")
			return
		}
		if err := s.deps.Users.UpdateUserPassword(r.Context(), id, hash); err != nil {
			writePGErr(w, err)
			return
		}
	}
	u.PasswordHash = ""
	auth.WriteJSON(w, http.StatusOK, u, nil)
}

func (s *Server) handleDeleteUser(w http.ResponseWriter, r *http.Request) {
	id, err := parseIDParam(r, "id")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "validation", err.Error())
		return
	}
	if err := s.deps.Users.DeleteUser(r.Context(), id); err != nil {
		writePGErr(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleListAudit(w http.ResponseWriter, r *http.Request) {
	limit := 100
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := parseLimitParam(v); err == nil {
			limit = n
		}
	}
	rows, err := s.deps.Audit.ListAudit(r.Context(), limit)
	if err != nil {
		writeErr(w, 500, "internal", "gagal membaca audit log")
		return
	}
	if rows == nil {
		rows = []postgres.AuditRow{}
	}
	auth.WriteJSON(w, http.StatusOK, rows, nil)
}

func parseLimitParam(v string) (int, error) {
	return strconv.Atoi(v)
}

func writePGErr(w http.ResponseWriter, err error) {
	if err == postgres.ErrNotFound {
		writeErr(w, http.StatusNotFound, "not_found", "data tidak ditemukan")
		return
	}
	switch postgres.PGErrorCode(err) {
	case "23505": // unique violation
		writeErr(w, http.StatusConflict, "conflict", "data sudah ada (duplikat)")
	case "23514", "23502", "22P02": // check / not null / invalid input
		writeErr(w, http.StatusBadRequest, "validation", "input tidak valid")
	case "23503": // FK violation
		writeErr(w, http.StatusBadRequest, "validation", "referensi tidak valid")
	default:
		writeErr(w, 500, "internal", "operasi database gagal")
	}
}
