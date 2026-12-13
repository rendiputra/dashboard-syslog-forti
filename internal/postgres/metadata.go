package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

// --- Sites ---

func scanSite(row pgx.Row) (*Site, error) {
	var s Site
	if err := row.Scan(&s.ID, &s.Code, &s.Name, &s.Timezone, &s.IsActive, &s.CreatedAt, &s.UpdatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return &s, nil
}

const siteCols = `id, code, name, timezone, is_active, created_at, updated_at`

// ListSites mengembalikan semua site.
func (p *Pool) ListSites(ctx context.Context) ([]Site, error) {
	rows, err := p.Query(ctx, `SELECT `+siteCols+` FROM sites ORDER BY code`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]Site, 0)
	for rows.Next() {
		s, err := scanSite(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *s)
	}
	return out, rows.Err()
}

// GetSite mengambil site berdasarkan ID.
func (p *Pool) GetSite(ctx context.Context, id int64) (*Site, error) {
	return scanSite(p.QueryRow(ctx, `SELECT `+siteCols+` FROM sites WHERE id=$1`, id))
}

// CreateSite membuat site baru.
func (p *Pool) CreateSite(ctx context.Context, s *Site) error {
	tz := s.Timezone
	if tz == "" {
		tz = "Asia/Jakarta"
	}
	return p.QueryRow(ctx,
		`INSERT INTO sites (code, name, timezone, is_active) VALUES ($1,$2,$3,$4)
		 RETURNING id, created_at, updated_at`, s.Code, s.Name, tz, s.IsActive).
		Scan(&s.ID, &s.CreatedAt, &s.UpdatedAt)
}

// UpdateSite memperbarui site.
func (p *Pool) UpdateSite(ctx context.Context, s *Site) error {
	tag, err := p.Exec(ctx,
		`UPDATE sites SET code=$2, name=$3, timezone=$4, is_active=$5, updated_at=now() WHERE id=$1`,
		s.ID, s.Code, s.Name, s.Timezone, s.IsActive)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// DeleteSite menghapus site.
func (p *Pool) DeleteSite(ctx context.Context, id int64) error {
	tag, err := p.Exec(ctx, `DELETE FROM sites WHERE id=$1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// --- HA Groups ---

const haCols = `id, site_id, name, created_at, updated_at`

func scanHAGroup(row pgx.Row) (*HAGroup, error) {
	var g HAGroup
	if err := row.Scan(&g.ID, &g.SiteID, &g.Name, &g.CreatedAt, &g.UpdatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return &g, nil
}

// ListHAGroups mengembalikan semua HA group (opsional filter site).
func (p *Pool) ListHAGroups(ctx context.Context, siteID *int64) ([]HAGroup, error) {
	q := `SELECT ` + haCols + ` FROM ha_groups`
	var args []any
	if siteID != nil {
		q += ` WHERE site_id=$1`
		args = append(args, *siteID)
	}
	q += ` ORDER BY site_id, name`
	rows, err := p.Query(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]HAGroup, 0)
	for rows.Next() {
		g, err := scanHAGroup(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *g)
	}
	return out, rows.Err()
}

// CreateHAGroup membuat HA group baru.
func (p *Pool) CreateHAGroup(ctx context.Context, g *HAGroup) error {
	return p.QueryRow(ctx,
		`INSERT INTO ha_groups (site_id, name) VALUES ($1,$2) RETURNING id, created_at, updated_at`,
		g.SiteID, g.Name).Scan(&g.ID, &g.CreatedAt, &g.UpdatedAt)
}

// DeleteHAGroup menghapus HA group.
func (p *Pool) DeleteHAGroup(ctx context.Context, id int64) error {
	tag, err := p.Exec(ctx, `DELETE FROM ha_groups WHERE id=$1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// --- Device Metadata ---

const devMetaCols = `devid, vd, site_id, ha_group_id, executive_label, created_at, updated_at`

func scanDeviceMetadata(row pgx.Row) (*DeviceMetadata, error) {
	var d DeviceMetadata
	if err := row.Scan(&d.DevID, &d.VD, &d.SiteID, &d.HAGroupID, &d.ExecutiveLabel, &d.CreatedAt, &d.UpdatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	if d.ExecutiveLabel == "" {
		d.ExecutiveLabel = ""
	}
	return &d, nil
}

// ListDeviceMetadata mengembalikan semua mapping perangkat.
func (p *Pool) ListDeviceMetadata(ctx context.Context) ([]DeviceMetadata, error) {
	rows, err := p.Query(ctx, `SELECT `+devMetaCols+` FROM device_metadata ORDER BY devid, vd`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]DeviceMetadata, 0)
	for rows.Next() {
		d, err := scanDeviceMetadata(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *d)
	}
	return out, rows.Err()
}

// UpsertDeviceMetadata membuat atau memperbarui mapping (devid, vd).
func (p *Pool) UpsertDeviceMetadata(ctx context.Context, d *DeviceMetadata) error {
	return p.QueryRow(ctx,
		`INSERT INTO device_metadata (devid, vd, site_id, ha_group_id, executive_label)
		 VALUES ($1,$2,$3,$4,$5)
		 ON CONFLICT (devid, vd) DO UPDATE SET site_id=EXCLUDED.site_id, ha_group_id=EXCLUDED.ha_group_id,
		   executive_label=EXCLUDED.executive_label, updated_at=now()
		 RETURNING created_at, updated_at`,
		d.DevID, d.VD, d.SiteID, d.HAGroupID, nullStr(d.ExecutiveLabel)).
		Scan(&d.CreatedAt, &d.UpdatedAt)
}

// DeleteDeviceMetadata menghapus mapping.
func (p *Pool) DeleteDeviceMetadata(ctx context.Context, devid, vd string) error {
	tag, err := p.Exec(ctx, `DELETE FROM device_metadata WHERE devid=$1 AND vd=$2`, devid, vd)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// --- Interface Capacities ---

const ifaceCols = `devid, vd, interface_name, vwlname, capacity_mbps, display_label, is_wan, created_at, updated_at`

func scanInterfaceCapacity(row pgx.Row) (*InterfaceCapacity, error) {
	var c InterfaceCapacity
	if err := row.Scan(&c.DevID, &c.VD, &c.InterfaceName, &c.VWLName, &c.CapacityMbps, &c.DisplayLabel, &c.IsWAN, &c.CreatedAt, &c.UpdatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return &c, nil
}

// ListInterfaceCapacities mengembalikan semua kapasitas (filter WAN bila diminta).
func (p *Pool) ListInterfaceCapacities(ctx context.Context, wanOnly bool) ([]InterfaceCapacity, error) {
	q := `SELECT ` + ifaceCols + ` FROM interface_capacities`
	if wanOnly {
		q += ` WHERE is_wan=true`
	}
	q += ` ORDER BY devid, vd, interface_name`
	rows, err := p.Query(ctx, q)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]InterfaceCapacity, 0)
	for rows.Next() {
		c, err := scanInterfaceCapacity(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *c)
	}
	return out, rows.Err()
}

// UpsertInterfaceCapacity membuat atau memperbarui kapasitas per (devid,vd,interface).
func (p *Pool) UpsertInterfaceCapacity(ctx context.Context, c *InterfaceCapacity) error {
	var vwl any
	if c.VWLName != nil && *c.VWLName != "" {
		vwl = *c.VWLName
	}
	return p.QueryRow(ctx,
		`INSERT INTO interface_capacities (devid, vd, interface_name, vwlname, capacity_mbps, display_label, is_wan)
		 VALUES ($1,$2,$3,$4,$5,$6,$7)
		 ON CONFLICT (devid, vd, interface_name) DO UPDATE SET vwlname=EXCLUDED.vwlname,
		   capacity_mbps=EXCLUDED.capacity_mbps, display_label=EXCLUDED.display_label,
		   is_wan=EXCLUDED.is_wan, updated_at=now()
		 RETURNING created_at, updated_at`,
		c.DevID, c.VD, c.InterfaceName, vwl, c.CapacityMbps, nullStr(c.DisplayLabel), c.IsWAN).
		Scan(&c.CreatedAt, &c.UpdatedAt)
}

// DeleteInterfaceCapacity menghapus kapasitas.
func (p *Pool) DeleteInterfaceCapacity(ctx context.Context, devid, vd, iface string) error {
	tag, err := p.Exec(ctx, `DELETE FROM interface_capacities WHERE devid=$1 AND vd=$2 AND interface_name=$3`, devid, vd, iface)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

var _ = time.Now
