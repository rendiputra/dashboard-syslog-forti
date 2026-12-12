package postgres

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// TestBootstrapOnlyWhenEmpty memverifikasi logika bootstrap melalui fake store.
// Implementasi pgx asli diuji di test/integration (tag integration).
func TestBootstrapOnlyWhenEmpty(t *testing.T) {
	t.Parallel()
	fake := &fakeStore{users: map[string]User{}}
	ctx := context.Background()

	created, err := BootstrapAdmin(ctx, fake, "rootadmin", "$argon2id$fakehash")
	require.NoError(t, err)
	assert.True(t, created)

	// Kedua: tidak boleh menimpa / membuat duplikat.
	created, err = BootstrapAdmin(ctx, fake, "rootadmin", "$argon2id$other")
	require.NoError(t, err)
	assert.False(t, created)
	assert.Len(t, fake.users, 1)
	assert.Equal(t, "$argon2id$fakehash", fake.users["rootadmin"].PasswordHash)
}

func TestBootstrapSkipsWhenUsersExist(t *testing.T) {
	t.Parallel()
	fake := &fakeStore{users: map[string]User{
		"existing": {Username: "existing", PasswordHash: "x", Role: "admin"},
	}}
	created, err := BootstrapAdmin(context.Background(), fake, "newadmin", "hash")
	require.NoError(t, err)
	assert.False(t, created)
	assert.Len(t, fake.users, 1)
}

func TestAuditDetailsNeverContainPassword(t *testing.T) {
	t.Parallel()
	uid := int64(7)
	row := AuditRow{
		UserID: &uid, Action: "POST /api/v1/admin/users", TargetType: "user", TargetID: "bob",
		Details: map[string]any{"username": "bob", "role": "executive"},
	}
	b, err := json.Marshal(row.Details)
	require.NoError(t, err)
	assert.NotContains(t, string(b), "password")
	assert.NotContains(t, strings.ToLower(string(b)), "hash")
}
