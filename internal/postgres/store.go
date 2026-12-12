package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
)

// ErrNotFound menandakan baris tidak ditemukan (HTTP 404 di handler).
var ErrNotFound = errors.New("tidak ditemukan")

// UserStore adalah antarmuka penyimpanan user (untuk bootstrap + auth + CRUD admin).
type UserStore interface {
	GetUserByUsername(ctx context.Context, username string) (*User, error)
	CreateUser(ctx context.Context, u *User) error
	UpdateUser(ctx context.Context, u *User) error
	DeleteUser(ctx context.Context, id int64) error
	ListUsers(ctx context.Context) ([]User, error)
	CountUsers(ctx context.Context) (int64, error)
}

// BootstrapAdmin membuat user admin pertama HANYA bila tabel users kosong.
// Mengembalikan created=true bila user dibuat. Password sudah berupa hash.
func BootstrapAdmin(ctx context.Context, store UserStore, username, passwordHash string) (bool, error) {
	if strings.TrimSpace(username) == "" || strings.TrimSpace(passwordHash) == "" {
		return false, fmt.Errorf("username/passwordHash bootstrap kosong")
	}
	n, err := store.CountUsers(ctx)
	if err != nil {
		return false, fmt.Errorf("hitung users: %w", err)
	}
	if n > 0 {
		return false, nil
	}
	u := &User{Username: username, PasswordHash: passwordHash, Role: RoleAdmin, IsActive: true}
	if err := store.CreateUser(ctx, u); err != nil {
		return false, fmt.Errorf("bootstrap admin: %w", err)
	}
	return true, nil
}
