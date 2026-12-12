// Package auth menyediakan hashing password argon2id dan JWT HS256.
// Parameter argon2id dipilih ramah memori container 1 GB (GOMEMLIMIT 820 MiB):
// m=32768 KiB (32 MiB), t=2, p=1, salt 16 byte acak. Verifikasi dibatasi
// semaphore 4 bersamaan agar lonjakan login tidak memicu OOM.
package auth

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/argon2"
)

const (
	argonMemoryKiB = 32768
	argonTime      = 2
	argonThreads   = 1
	saltLen        = 16
	keyLen         = 32
)

// verifySem membatasi verifikasi password bersamaan (anti-OOM saat login flood).
var verifySem = make(chan struct{}, 4)

// HashPassword membuat hash PHC argon2id untuk password plaintext.
func HashPassword(password string) (string, error) {
	salt := make([]byte, saltLen)
	if _, err := rand.Read(salt); err != nil {
		return "", fmt.Errorf("salt acak: %w", err)
	}
	key := argon2.IDKey([]byte(password), salt, argonTime, argonMemoryKiB, argonThreads, keyLen)
	return encodePHC(salt, key), nil
}

// VerifyPassword memverifikasi password terhadap hash PHC argon2id.
// Perbandingan akhir memakai constant-time compare.
func VerifyPassword(hash, password string) bool {
	salt, want, m, t, p, err := decodePHC(hash)
	if err != nil {
		return false
	}
	verifySem <- struct{}{}
	defer func() { <-verifySem }()

	got := argon2.IDKey([]byte(password), salt, t, m, uint8(p), uint32(len(want)))
	return subtle.ConstantTimeCompare(got, want) == 1
}

func encodePHC(salt, key []byte) string {
	return fmt.Sprintf("$argon2id$v=19$m=%d,t=%d,p=%d$%s$%s",
		argonMemoryKiB, argonTime, argonThreads,
		base64.RawStdEncoding.EncodeToString(salt),
		base64.RawStdEncoding.EncodeToString(key))
}

var errBadPHC = errors.New("format hash tidak valid")

func decodePHC(s string) (salt, key []byte, memKiB, timeCost, threads uint32, err error) {
	parts := strings.Split(s, "$")
	// Format: ["", "argon2id", "v=19", "m=...,t=...,p=...", saltB64, keyB64]
	if len(parts) != 6 || parts[1] != "argon2id" {
		return nil, nil, 0, 0, 0, errBadPHC
	}
	params := map[string]uint32{}
	for _, kv := range strings.Split(parts[3], ",") {
		eq := strings.IndexByte(kv, '=')
		if eq < 0 {
			return nil, nil, 0, 0, 0, errBadPHC
		}
		v, e := strconv.ParseUint(kv[eq+1:], 10, 32)
		if e != nil {
			return nil, nil, 0, 0, 0, errBadPHC
		}
		params[kv[:eq]] = uint32(v)
	}
	salt, err = base64.RawStdEncoding.DecodeString(parts[4])
	if err != nil {
		return nil, nil, 0, 0, 0, errBadPHC
	}
	key, err = base64.RawStdEncoding.DecodeString(parts[5])
	if err != nil {
		return nil, nil, 0, 0, 0, errBadPHC
	}
	if len(salt) == 0 || len(key) == 0 {
		return nil, nil, 0, 0, 0, errBadPHC
	}
	return salt, key, params["m"], params["t"], params["p"], nil
}

// Claims adalah klaim JWT login.
type Claims struct {
	UserID   int64  `json:"uid"`
	Username string `json:"sub"`
	Role     string `json:"role"`
	jwt.RegisteredClaims
}

// Service menerbitkan dan memverifikasi JWT HS256.
type Service struct {
	secret []byte
	ttl    time.Duration
}

// New membuat Service JWT dengan secret dan TTL sesi.
// ttl == 0 berarti 60 menit; ttl negatif menghasilkan token yang sudah
// kedaluwarsa (berguna untuk pengujian, tidak dipakai di produksi).
func New(secret string, ttl time.Duration) *Service {
	if ttl == 0 {
		ttl = 60 * time.Minute
	}
	return &Service{secret: []byte(secret), ttl: ttl}
}

// Issue membuat token baru untuk satu user.
func (s *Service) Issue(userID int64, username, role string) (string, error) {
	now := time.Now()
	claims := Claims{
		UserID: userID, Username: username, Role: role,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   username,
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(s.ttl)),
		},
	}
	tok := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return tok.SignedString(s.secret)
}

// Parse memverifikasi signature HS256 + expiry dan mengembalikan claims.
func (s *Service) Parse(token string) (*Claims, error) {
	claims := &Claims{}
	parsed, err := jwt.ParseWithClaims(token, claims, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("metode sign tidak diizinkan: %v", t.Header["alg"])
		}
		return s.secret, nil
	}, jwt.WithValidMethods([]string{"HS256"}))
	if err != nil {
		return nil, err
	}
	if !parsed.Valid {
		return nil, errors.New("token tidak valid")
	}
	return claims, nil
}
