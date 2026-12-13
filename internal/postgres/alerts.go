package postgres

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/jackc/pgx/v5"
)

const alertCols = `id, name, module, condition, severity, is_enabled, created_by, created_at, updated_at`

func scanAlertRule(row pgx.Row) (*AlertRule, error) {
	var a AlertRule
	var cond []byte
	if err := row.Scan(&a.ID, &a.Name, &a.Module, &cond, &a.Severity, &a.IsEnabled, &a.CreatedBy, &a.CreatedAt, &a.UpdatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	if len(cond) > 0 {
		_ = json.Unmarshal(cond, &a.Condition)
	}
	if a.Condition == nil {
		a.Condition = map[string]any{}
	}
	return &a, nil
}

// ListAlertRules mengembalikan semua rule.
func (p *Pool) ListAlertRules(ctx context.Context) ([]AlertRule, error) {
	rows, err := p.Query(ctx, `SELECT `+alertCols+` FROM alert_rules ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]AlertRule, 0)
	for rows.Next() {
		a, err := scanAlertRule(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *a)
	}
	return out, rows.Err()
}

// GetAlertRule mengambil satu rule.
func (p *Pool) GetAlertRule(ctx context.Context, id int64) (*AlertRule, error) {
	return scanAlertRule(p.QueryRow(ctx, `SELECT `+alertCols+` FROM alert_rules WHERE id=$1`, id))
}

// CreateAlertRule membuat rule baru.
func (p *Pool) CreateAlertRule(ctx context.Context, a *AlertRule) error {
	cond := a.Condition
	if cond == nil {
		cond = map[string]any{}
	}
	return p.QueryRow(ctx,
		`INSERT INTO alert_rules (name, module, condition, severity, is_enabled, created_by)
		 VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, created_at, updated_at`,
		a.Name, a.Module, cond, a.Severity, a.IsEnabled, a.CreatedBy).
		Scan(&a.ID, &a.CreatedAt, &a.UpdatedAt)
}

// UpdateAlertRule memperbarui rule.
func (p *Pool) UpdateAlertRule(ctx context.Context, a *AlertRule) error {
	cond := a.Condition
	if cond == nil {
		cond = map[string]any{}
	}
	tag, err := p.Exec(ctx,
		`UPDATE alert_rules SET name=$2, module=$3, condition=$4, severity=$5, is_enabled=$6, updated_at=now() WHERE id=$1`,
		a.ID, a.Name, a.Module, cond, a.Severity, a.IsEnabled)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// DeleteAlertRule menghapus rule.
func (p *Pool) DeleteAlertRule(ctx context.Context, id int64) error {
	tag, err := p.Exec(ctx, `DELETE FROM alert_rules WHERE id=$1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}
