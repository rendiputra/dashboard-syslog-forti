package auth

import (
	"context"
	"encoding/json"
	"net"
	"net/http"
	"strings"
)

// Role pengguna (sinkron dengan CHECK di 01_schema.sql).
const (
	RoleAdmin           = "admin"
	RoleNetworkEngineer = "network_engineer"
	RoleExecutive       = "executive"
)

type ctxKey struct{}

// ClaimsFromContext mengambil klaim dari context request (nil bila belum diautentikasi).
func ClaimsFromContext(ctx context.Context) *Claims {
	v := ctx.Value(ctxKey{})
	if c, ok := v.(*Claims); ok {
		return c
	}
	return nil
}

func withClaims(ctx context.Context, c *Claims) context.Context {
	return context.WithValue(ctx, ctxKey{}, c)
}

// WriteError menulis error JSON seragam: {"error":{"code":..,"message":..}}.
func WriteError(w http.ResponseWriter, status int, code, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"error": map[string]any{"code": code, "message": message},
	})
}

// WriteJSON menulis respons sukses {"data":...} (+meta bila ada).
func WriteJSON(w http.ResponseWriter, status int, data any, meta map[string]any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	body := map[string]any{"data": data}
	if meta != nil {
		body["meta"] = meta
	}
	_ = json.NewEncoder(w).Encode(body)
}

// RequireAuth memvalidasi header Authorization Bearer dan menyuntikkan claims.
func RequireAuth(svc *Service) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			hdr := strings.TrimSpace(r.Header.Get("Authorization"))
			if !strings.HasPrefix(hdr, "Bearer ") {
				WriteError(w, http.StatusUnauthorized, "unauthorized", "header Authorization Bearer wajib")
				return
			}
			claims, err := svc.Parse(strings.TrimSpace(strings.TrimPrefix(hdr, "Bearer ")))
			if err != nil {
				WriteError(w, http.StatusUnauthorized, "unauthorized", "token tidak valid atau kedaluwarsa")
				return
			}
			next.ServeHTTP(w, r.WithContext(withClaims(r.Context(), claims)))
		})
	}
}

// RequireRole menolak request yang role-nya di luar daftar yang diizinkan (403).
func RequireRole(allowed ...string) func(http.Handler) http.Handler {
	set := make(map[string]bool, len(allowed))
	for _, r := range allowed {
		set[r] = true
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims := ClaimsFromContext(r.Context())
			if claims == nil {
				WriteError(w, http.StatusUnauthorized, "unauthorized", "belum terotentikasi")
				return
			}
			if !set[claims.Role] {
				WriteError(w, http.StatusForbidden, "forbidden", "role "+claims.Role+" tidak memiliki akses ke endpoint ini")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// ClientIP mengekstrak IP klien dari RemoteAddr (tanpa mempercayai X-Forwarded-For mentah).
func ClientIP(r *http.Request) string {
	if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
		parts := strings.Split(xff, ",")
		if len(parts) > 0 {
			return strings.TrimSpace(parts[0])
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}
