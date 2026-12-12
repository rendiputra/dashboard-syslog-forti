package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const userCols = `id, username, password_hash, role, display_name, is_active, created_at, updated_at`

func scanUser(row pgx.Row) (*User, error) {
	var u User
	var display *string
	if err := row.Scan(&u.ID, &u.Username, &u.PasswordHash, &u.Role, &display, &u.IsActive, &u.CreatedAt, &u.UpdatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	if display != nil {
		u.DisplayName = *display
	}
	return &u, nil
}

// GetUserByUsername mengambil user berdasarkan username.
func (p *Pool) GetUserByUsername(ctx context.Context, username string) (*User, error) {
	return scanUser(p.QueryRow(ctx, `SELECT `+userCols+` FROM users WHERE username=$1`, username))
}

// CreateUser menginsert user baru; mengembalikan error PG mentah (handler memetakan 23505->409, 23514->400).
func (p *Pool) CreateUser(ctx context.Context, u *User) error {
	display := nullStr(u.DisplayName)
	return p.QueryRow(ctx,
		`INSERT INTO users (username, password_hash, role, display_name, is_active)
		 VALUES ($1,$2,$3,$4,$5) RETURNING id, created_at, updated_at`,
		u.Username, u.PasswordHash, u.Role, display, u.IsActive).
		Scan(&u.ID, &u.CreatedAt, &u.UpdatedAt)
}

// UpdateUser memperbarui user berdasarkan ID.
func (p *Pool) UpdateUser(ctx context.Context, u *User) error {
	display := nullStr(u.DisplayName)
	tag, err := p.Exec(ctx,
		`UPDATE users SET username=$2, role=$3, display_name=$4, is_active=$5, updated_at=now() WHERE id=$1`,
		u.ID, u.Username, u.Role, display, u.IsActive)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// UpdateUserPassword mengganti hash password (jalur terpisah agar tidak ter-log).
func (p *Pool) UpdateUserPassword(ctx context.Context, id int64, hash string) error {
	tag, err := p.Exec(ctx, `UPDATE users SET password_hash=$2, updated_at=now() WHERE id=$1`, id, hash)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// DeleteUser menghapus user berdasarkan ID.
func (p *Pool) DeleteUser(ctx context.Context, id int64) error {
	tag, err := p.Exec(ctx, `DELETE FROM users WHERE id=$1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// ListUsers mengembalikan semua user terurut username.
func (p *Pool) ListUsers(ctx context.Context) ([]User, error) {
	rows, err := p.Query(ctx, `SELECT `+userCols+` FROM users ORDER BY username`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]User, 0)
	for rows.Next() {
		u, err := scanUser(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *u)
	}
	return out, rows.Err()
}

// CountUsers menghitung jumlah user (untuk bootstrap).
func (p *Pool) CountUsers(ctx context.Context) (int64, error) {
	var n int64
	if err := p.QueryRow(ctx, `SELECT count(*) FROM users`).Scan(&n); err != nil {
		return 0, err
	}
	return n, nil
}

func nullStr(s string) any {
	if s == "" {
		return nil
	}
	return s
}

// PGErrorCode mengembalikan SQLSTATE dari error pgx ("" bila bukan PG error).
func PGErrorCode(err error) string {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		return pgErr.Code
	}
	return ""
}

// WrapStoreErr membungkus pesan yang ramah handler.
func WrapStoreErr(op string, err error) error {
	return fmt.Errorf("%s: %w", op, err)
}
