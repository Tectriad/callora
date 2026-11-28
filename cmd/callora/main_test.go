package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestRunInitGeneratesGoDocsFile(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "go.mod"), []byte("module example.com/demo\n\ngo 1.25.0\n\nrequire github.com/gin-gonic/gin v1.11.0\n"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "main.go"), []byte(`package main

import "github.com/gin-gonic/gin"

func main() {
	r := gin.New()
	r.GET("/ping", Ping)
}

func Ping(c *gin.Context) {}
`), 0644); err != nil {
		t.Fatal(err)
	}

	runInit([]string{"--dir", dir})

	specPath := filepath.Join(dir, "docs", "callora.json")
	docsGoPath := filepath.Join(dir, "docs", "docs.go")

	if _, err := os.Stat(specPath); err != nil {
		t.Fatalf("expected %s to exist: %v", specPath, err)
	}
	raw, err := os.ReadFile(docsGoPath)
	if err != nil {
		t.Fatalf("expected %s to exist: %v", docsGoPath, err)
	}
	content := string(raw)
	for _, want := range []string{"package docs", "//go:embed callora.json", "var SwaggerInfo = DocInfo{}", "func ReadDoc() string"} {
		if !strings.Contains(content, want) {
			t.Errorf("expected docs.go to contain %q", want)
		}
	}
}
