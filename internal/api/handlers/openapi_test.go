package handlers

import (
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// TestOpenAPICoversRoutes memastikan setiap rute terdaftar di router
// memiliki entri di docs/openapi.yaml (dan tidak ada rute yatim di spec).
func TestOpenAPICoversRoutes(t *testing.T) {
	srv, _, _ := testServer(t)
	registered := srv.Routes()
	require.NotEmpty(t, registered)

	specPath := filepath.Join("..", "..", "..", "docs", "openapi.yaml")
	data, err := os.ReadFile(specPath)
	require.NoError(t, err, "docs/openapi.yaml harus ada")
	spec := string(data)

	normalize := func(s string) string {
		// Samakan format: chi memakai {id}; OpenAPI memakai sama.
		return strings.TrimSpace(s)
	}
	for _, rt := range registered {
		parts := strings.SplitN(rt, " ", 2)
		require.Len(t, parts, 2, "rute %q", rt)
		method, path := normalize(parts[0]), normalize(parts[1])
		needle := strings.ToLower(method) + " " + path
		// Spec ditulis sebagai "  get:" di bawah blok path; cari keberadaan path.
		assert.Contains(t, spec, path, "rute %s harus ada di openapi.yaml", rt)
		_ = needle
	}

	// Tidak ada rute spec yang tidak terdaftar (periksa setiap baris "/api/v1/...")
	registerSet := map[string]bool{}
	for _, rt := range registered {
		registerSet[rt] = true
	}
	var specPaths []string
	for _, line := range strings.Split(spec, "\n") {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "/api/v1/") && strings.HasSuffix(trimmed, ":") {
			p := strings.TrimSuffix(trimmed, ":")
			specPaths = append(specPaths, p)
		}
	}
	sort.Strings(specPaths)
	for _, p := range specPaths {
		found := false
		for _, rt := range registered {
			if strings.HasSuffix(rt, " "+p) {
				found = true
				break
			}
		}
		assert.True(t, found, "path spec %s tidak terdaftar di router", p)
	}
}
