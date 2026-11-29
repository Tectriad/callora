package main

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Tectriad/callora/internal/diff"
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

func TestRunInitGeneratesGitModelDiffAndWatchReloads(t *testing.T) {
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git binary unavailable")
	}

	dir := t.TempDir()
	runGit := func(args ...string) {
		t.Helper()
		cmd := exec.Command("git", append([]string{"-C", dir}, args...)...)
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("git %v failed: %v\n%s", args, err, string(out))
		}
	}

	runGit("init")
	runGit("config", "user.email", "test@example.com")
	runGit("config", "user.name", "Test User")

	if err := os.WriteFile(filepath.Join(dir, "go.mod"), []byte("module example.com/orders\n\ngo 1.25.0\n\nrequire github.com/gin-gonic/gin v1.11.0\n"), 0644); err != nil {
		t.Fatal(err)
	}
	v1Code := `package main

import "github.com/gin-gonic/gin"

type CreateOrderReq struct {
	Email string ` + "`json:\"email\"`" + `
}

func CreateOrder(c *gin.Context) {
	var req CreateOrderReq
	_ = c.ShouldBindJSON(&req)
}

func main() {
	r := gin.New()
	r.POST("/orders", CreateOrder)
}
`
	mainPath := filepath.Join(dir, "main.go")
	if err := os.WriteFile(mainPath, []byte(v1Code), 0644); err != nil {
		t.Fatal(err)
	}
	runGit("add", ".")
	runGit("commit", "-m", "initial")

	v2Code := strings.Replace(v1Code, "Email string `json:\"email\"`", "Email string `json:\"email\"`\n\tTotal int    `json:\"total\"`", 1)
	if err := os.WriteFile(mainPath, []byte(v2Code), 0644); err != nil {
		t.Fatal(err)
	}

	runInit([]string{"--dir", dir})

	diffRaw, err := os.ReadFile(filepath.Join(dir, "docs", "callora-diff.json"))
	if err != nil {
		t.Fatalf("expected callora-diff.json to exist: %v", err)
	}
	var parsed diff.SpecDiff
	if err := json.Unmarshal(diffRaw, &parsed); err != nil {
		t.Fatalf("invalid callora-diff.json: %v", err)
	}
	if !parsed.Available {
		t.Fatalf("expected diff available=true, got message=%q", parsed.Message)
	}
	epDiff, ok := parsed.Endpoints["POST /orders"]
	if !ok || epDiff.Status != "modified" || len(epDiff.Changes) != 1 || epDiff.Changes[0].Path != "total" {
		t.Fatalf("unexpected POST /orders diff: %+v", epDiff)
	}

	// Verify watchProjectLoop detects file save cleanly and ignores excluded outputs.
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	triggered := make(chan struct{}, 2)
	excl := collectGeneratedExclusions(filepath.Join(dir, "docs", "callora.json"), filepath.Join(dir, "docs", "callora-diff.json"), filepath.Join(dir, "docs", "docs.go"), false, filepath.Join(dir, "docs"))
	go watchProjectLoop(ctx, dir, excl, func() {
		select {
		case triggered <- struct{}{}:
		default:
		}
	})

	time.Sleep(150 * time.Millisecond)
	v3Code := strings.Replace(v2Code, "Total int    `json:\"total\"`", "Total int    `json:\"total\"`\n\tNote  string `json:\"note\"`", 1)
	if err := os.WriteFile(mainPath, []byte(v3Code), 0644); err != nil {
		t.Fatal(err)
	}

	select {
	case <-triggered:
	case <-time.After(3 * time.Second):
		t.Fatalf("expected watchProjectLoop to trigger after saving main.go")
	}
}
