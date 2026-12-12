package postgres

import (
	"time"
)

// Role pengguna (CHECK di DB: admin, network_engineer, executive).
const (
	RoleAdmin           = "admin"
	RoleNetworkEngineer = "network_engineer"
	RoleExecutive       = "executive"
)

// User adalah satu baris tabel users. PasswordHash tidak pernah dikembalikan API.
type User struct {
	ID           int64     `json:"id"`
	Username     string    `json:"username"`
	PasswordHash string    `json:"-"`
	Role         string    `json:"role"`
	DisplayName  string    `json:"display_name,omitempty"`
	IsActive     bool      `json:"is_active"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

// Site adalah satu baris tabel sites.
type Site struct {
	ID        int64     `json:"id"`
	Code      string    `json:"code"`
	Name      string    `json:"name"`
	Timezone  string    `json:"timezone"`
	IsActive  bool      `json:"is_active"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

// HAGroup adalah satu baris tabel ha_groups.
type HAGroup struct {
	ID        int64     `json:"id"`
	SiteID    int64     `json:"site_id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

// DeviceMetadata memetakan (devid, vd) ke site + HA group + label eksekutif.
type DeviceMetadata struct {
	DevID          string    `json:"devid"`
	VD             string    `json:"vd"`
	SiteID         int64     `json:"site_id"`
	HAGroupID      *int64    `json:"ha_group_id,omitempty"`
	ExecutiveLabel string    `json:"executive_label,omitempty"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

// InterfaceCapacity adalah kapasitas bandwidth per interface / SD-WAN member.
type InterfaceCapacity struct {
	DevID         string    `json:"devid"`
	VD            string    `json:"vd"`
	InterfaceName string    `json:"interface_name"`
	VWLName       *string   `json:"vwlname,omitempty"`
	CapacityMbps  float64   `json:"capacity_mbps"`
	DisplayLabel  string    `json:"display_label,omitempty"`
	IsWAN         bool      `json:"is_wan"`
	CreatedAt     time.Time `json:"created_at"`
	UpdatedAt     time.Time `json:"updated_at"`
}

// AlertRule adalah satu aturan alert.
type AlertRule struct {
	ID        int64          `json:"id"`
	Name      string         `json:"name"`
	Module    string         `json:"module"`
	Condition map[string]any `json:"condition"`
	Severity  string         `json:"severity"`
	IsEnabled bool           `json:"is_enabled"`
	CreatedBy *int64         `json:"created_by,omitempty"`
	CreatedAt time.Time      `json:"created_at"`
	UpdatedAt time.Time      `json:"updated_at"`
}

// AuditRow adalah satu baris audit_app_actions.
// Details WAJIB tidak mengandung password/hash (diverifikasi test).
type AuditRow struct {
	ID         int64          `json:"id,omitempty"`
	UserID     *int64         `json:"user_id,omitempty"`
	Action     string         `json:"action"`
	TargetType string         `json:"target_type,omitempty"`
	TargetID   string         `json:"target_id,omitempty"`
	Details    map[string]any `json:"details,omitempty"`
	IP         string         `json:"ip,omitempty"`
	CreatedAt  time.Time      `json:"created_at,omitempty"`
}
