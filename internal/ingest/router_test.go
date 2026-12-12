package ingest

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"dashboard-syslogd-forti/internal/clickhouse"
	"dashboard-syslogd-forti/internal/syslog"
)

func mkRecord(logID, typ, subtype string) *syslog.Record {
	r := syslog.GetRecord()
	r.LogID = logID
	r.Type = typ
	r.Subtype = subtype
	r.DevID = "FG01"
	r.DevName = "FGT-01"
	r.VD = "root"
	r.TS = time.Now()
	r.IngestTS = r.TS
	return r
}

func TestRouteTrafficOnlyRaw(t *testing.T) {
	t.Parallel()
	r := mkRecord("0000000013", "traffic", "forward")
	defer syslog.PutRecord(r)
	assert.Equal(t, []string{clickhouse.TableLogsRaw}, Route(r))
}

func TestRouteUTM(t *testing.T) {
	t.Parallel()
	r := mkRecord("0104032001", "utm", "ips")
	defer syslog.PutRecord(r)
	assert.Equal(t, []string{clickhouse.TableLogsRaw, clickhouse.TableUTMEvents}, Route(r))
}

func TestRoutePerfStatToDeviceHealth(t *testing.T) {
	t.Parallel()
	r := mkRecord("0100040704", "event", "system")
	defer syslog.PutRecord(r)
	assert.Equal(t, []string{clickhouse.TableLogsRaw, clickhouse.TableDeviceHealth}, Route(r))
}

func TestRoutePerfStatRequiresSystemSubtype(t *testing.T) {
	t.Parallel()
	// logid perf-stat tetapi subtype bukan system -> tidak ke device_health (raw saja per aturan routing)
	r := mkRecord("0100040704", "event", "other")
	defer syslog.PutRecord(r)
	assert.Equal(t, []string{clickhouse.TableLogsRaw}, Route(r))
}

func TestRouteVPNAndUser(t *testing.T) {
	t.Parallel()
	for _, sub := range []string{"vpn", "user"} {
		r := mkRecord("0100041972", "event", sub)
		got := Route(r)
		syslog.PutRecord(r)
		require.Equal(t, []string{clickhouse.TableLogsRaw, clickhouse.TableVPNAuthEvents}, got, "subtype=%s", sub)
	}
}

func TestRouteSDWAN(t *testing.T) {
	t.Parallel()
	r := mkRecord("0100042803", "event", "sdwan")
	defer syslog.PutRecord(r)
	assert.Equal(t, []string{clickhouse.TableLogsRaw, clickhouse.TableSDWANSLA}, Route(r))
}

func TestRouteConfigAudit(t *testing.T) {
	t.Parallel()
	r := mkRecord("0100044544", "event", "system")
	defer syslog.PutRecord(r)
	assert.Equal(t, []string{clickhouse.TableLogsRaw, clickhouse.TableConfigAudit}, Route(r))
}

func TestPrepareConfigAuditFillsChangesAndFlags(t *testing.T) {
	t.Parallel()
	r := syslog.GetRecord()
	defer syslog.PutRecord(r)
	r.LogID = "0100044544"
	r.Type = "event"
	r.Subtype = "system"
	r.AdminUser = "admin"
	r.UIRaw = "GUI(10.10.1.50)"
	r.UIChannel = "GUI"
	r.CfgPath = "firewall.policy"
	r.CfgObj = "10"
	r.CfgAttrRaw = "name[old->NewName]srcintf[port1->port2]dstintf[wan1->wan2]status[enable]"
	r.Action = "edit"

	PrepareConfigAudit(r)
	assert.True(t, r.CfgAttrParseOK)
	assert.Equal(t, []string{"name", "srcintf", "dstintf", "status"}, r.ChangesAttr)
	assert.Equal(t, []string{"old", "port1", "wan1", ""}, r.ChangesOldVal)
	assert.Equal(t, []string{"NewName", "port2", "wan2", "enable"}, r.ChangesNewVal)
	assert.False(t, r.IsSystemEvent)
}

func TestPrepareConfigAuditMalformed(t *testing.T) {
	t.Parallel()
	r := syslog.GetRecord()
	defer syslog.PutRecord(r)
	r.LogID = "0100044545"
	r.CfgAttrRaw = "name[unterminated"
	PrepareConfigAudit(r)
	assert.False(t, r.CfgAttrParseOK)
	assert.Empty(t, r.ChangesAttr)
	assert.Equal(t, "name[unterminated", r.CfgAttrRaw, "raw harus utuh")
	assert.True(t, r.IsSystemEvent) // admin kosong
}

func TestDimPolicySyncFromCfgAttr(t *testing.T) {
	t.Parallel()
	r := syslog.GetRecord()
	defer syslog.PutRecord(r)
	r.DevID = "FG01"
	r.VD = "root"
	r.LogID = "0100044544"
	r.CfgPath = "firewall.policy"
	r.CfgObj = "10"
	r.Action = "edit"
	r.AdminUser = "admin"
	r.IngestTS = time.Date(2026, 12, 12, 1, 2, 3, 0, time.UTC)
	r.CfgAttrRaw = "name[AllowWeb]srcintf[port1->port2]dstintf[wan1->wan2]status[enable]"

	PrepareConfigAudit(r)
	row, ok := DimPolicyFromConfig(r)
	require.True(t, ok)
	assert.Equal(t, "FG01", row.DevID)
	assert.Equal(t, "root", row.VD)
	assert.Equal(t, uint32(10), row.PolicyID)
	assert.Equal(t, "AllowWeb", row.PolicyName)
	assert.Equal(t, "port2", row.SrcIntf, "nilai new dari cfgattr")
	assert.Equal(t, "wan2", row.DstIntf)
	assert.Equal(t, "enable", row.Status)
	assert.False(t, row.IsDeleted)
	assert.Equal(t, "admin", row.UpdatedBy)
}

func TestDimPolicySyncDeleteAndNonPolicy(t *testing.T) {
	t.Parallel()
	r := syslog.GetRecord()
	defer syslog.PutRecord(r)
	r.DevID = "FG01"
	r.VD = "root"
	r.CfgObj = "7"
	r.Action = "Delete"
	r.CfgAttrRaw = "name[X]policyid[7]"
	r.CfgPath = "firewall.policy"
	PrepareConfigAudit(r)
	row, ok := DimPolicyFromConfig(r)
	require.True(t, ok)
	assert.True(t, row.IsDeleted, "action Delete harus is_deleted=1")

	r.CfgPath = "firewall.address"
	_, ok = DimPolicyFromConfig(r)
	assert.False(t, ok, "cfgpath non-policy tidak disinkronkan")
}

func TestRouteConserveModeEvents(t *testing.T) {
	t.Parallel()
	// conserve enter/exit tetap masuk device_health (dan raw) agar UI dapat membaca state.
	r := mkRecord("0100022011", "event", "system")
	defer syslog.PutRecord(r)
	got := Route(r)
	assert.Contains(t, got, clickhouse.TableDeviceHealth)
}
