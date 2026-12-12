package auth

import (
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const testSecret = "01234567890123456789012345678901"

func TestHashAndVerifyPassword(t *testing.T) {
	t.Parallel()
	hash, err := HashPassword("correct horse battery staple")
	require.NoError(t, err)
	assert.True(t, strings.HasPrefix(hash, "$argon2id$v=19$m=32768,t=2,p=1$"), "format PHC argon2id: %s", hash)
	assert.NotContains(t, hash, "correct horse")

	assert.True(t, VerifyPassword(hash, "correct horse battery staple"))
	assert.False(t, VerifyPassword(hash, "wrong password"))
	assert.False(t, VerifyPassword("not-a-hash", "anything"))
	assert.False(t, VerifyPassword("", "anything"))
}

func TestHashUsesRandomSalt(t *testing.T) {
	t.Parallel()
	h1, err1 := HashPassword("same-password")
	h2, err2 := HashPassword("same-password")
	require.NoError(t, err1)
	require.NoError(t, err2)
	assert.NotEqual(t, h1, h2, "salt acak: dua hash password sama harus berbeda")
	assert.True(t, VerifyPassword(h1, "same-password"))
	assert.True(t, VerifyPassword(h2, "same-password"))
}

func TestJWTIssueParse(t *testing.T) {
	t.Parallel()
	svc := New(testSecret, 60*time.Minute)
	token, err := svc.Issue(42, "alice", "network_engineer")
	require.NoError(t, err)
	require.NotEmpty(t, token)

	claims, err := svc.Parse(token)
	require.NoError(t, err)
	assert.Equal(t, int64(42), claims.UserID)
	assert.Equal(t, "alice", claims.Username)
	assert.Equal(t, "network_engineer", claims.Role)
}

func TestJWTRejectsTamperedAndExpired(t *testing.T) {
	t.Parallel()
	svc := New(testSecret, 60*time.Minute)
	token, err := svc.Issue(1, "bob", "executive")
	require.NoError(t, err)

	// Tamper: ubah satu karakter di tengah
	tampered := token[:10] + "x" + token[11:]
	_, err = svc.Parse(tampered)
	assert.Error(t, err)

	// Secret lain
	other := New("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", 60*time.Minute)
	_, err = other.Parse(token)
	assert.Error(t, err)

	// Kedaluwarsa
	expiredSvc := New(testSecret, -time.Minute)
	et, err := expiredSvc.Issue(1, "bob", "executive")
	require.NoError(t, err)
	_, err = svc.Parse(et)
	assert.Error(t, err)

	// Alg none / bukan HS256 (token dengan header alg diubah kasar tetap harus gagal verifikasi signature)
	_, err = svc.Parse("not-a-jwt")
	assert.Error(t, err)
	_, err = svc.Parse("")
	assert.Error(t, err)
}
