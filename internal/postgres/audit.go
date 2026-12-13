package postgres

import (
	"context"
	"encoding/json"
	"strings"
)

// LogAudit mencatat satu aksi mutasi aplikasi.
// Details disanitasi: key yang mengandung password/hash dibuang diam-diam
// (defense-in-depth di atas disiplin pemanggil).
func (p *Pool) LogAudit(ctx context.Context, row AuditRow) error {
	details := sanitizeDetails(row.Details)
	var ip any
	if strings.TrimSpace(row.IP) != "" {
		ip = row.IP
	}
	var userID any
	if row.UserID != nil {
		userID = *row.UserID
	}
	return p.QueryRow(ctx,
		`INSERT INTO audit_app_actions (user_id, action, target_type, target_id, details, ip)
		 VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, created_at`,
		userID, row.Action, nullStr(row.TargetType), nullStr(row.TargetID), details, ip).
		Scan(&row.ID, &row.CreatedAt)
}

// ListAudit mengembalikan audit terbaru (batas limit).
func (p *Pool) ListAudit(ctx context.Context, limit int) ([]AuditRow, error) {
	if limit <= 0 || limit > 500 {
		limit = 100
	}
	rows, err := p.Query(ctx,
		`SELECT id, user_id, action, target_type, target_id, details, host(ip), created_at
		 FROM audit_app_actions ORDER BY created_at DESC LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]AuditRow, 0)
	for rows.Next() {
		var r AuditRow
		var targetType, targetID *string
		var details []byte
		var ip *string
		if err := rows.Scan(&r.ID, &r.UserID, &r.Action, &targetType, &targetID, &details, &ip, &r.CreatedAt); err != nil {
			return nil, err
		}
		if targetType != nil {
			r.TargetType = *targetType
		}
		if targetID != nil {
			r.TargetID = *targetID
		}
		if ip != nil {
			r.IP = *ip
		}
		if len(details) > 0 {
			_ = json.Unmarshal(details, &r.Details)
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func sanitizeDetails(in map[string]any) map[string]any {
	if in == nil {
		return map[string]any{}
	}
	out := make(map[string]any, len(in))
	for k, v := range in {
		lk := strings.ToLower(k)
		if strings.Contains(lk, "password") || strings.Contains(lk, "hash") || lk == "secret" {
			continue
		}
		out[k] = v
	}
	return out
}
