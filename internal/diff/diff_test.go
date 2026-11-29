package diff_test

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"github.com/Tectriad/callora/internal/diff"
	"github.com/Tectriad/callora/internal/scanner"
	"github.com/Tectriad/callora/internal/spec"
)

func TestCompareSpecsDetectsModelChanges(t *testing.T) {
	oldSpec := spec.NewSpec("Orders", "1.0.0", "", "")
	oldSpec.EnsureSchema("CreateOrderReq", &spec.Schema{
		Type: "object",
		Properties: map[string]*spec.Schema{
			"email":      {Type: "string", Format: "email"},
			"amount":     {Type: "string"},
			"legacyCode": {Type: "string"},
		},
	})
	oldSpec.AddOperation("/api/v1/orders", "POST", &spec.Operation{
		Summary: "Create order",
		RequestBody: &spec.RequestBody{
			Content: map[string]spec.MediaType{
				"application/json": {Schema: &spec.Schema{Ref: "#/components/schemas/CreateOrderReq"}},
			},
		},
	})

	newSpec := spec.NewSpec("Orders", "1.0.0", "", "")
	newSpec.EnsureSchema("CreateOrderReq", &spec.Schema{
		Type: "object",
		Properties: map[string]*spec.Schema{
			"email":  {Type: "string", Format: "email"},
			"amount": {Type: "integer"},
			"phone":  {Type: "string"},
		},
	})
	newSpec.AddOperation("/api/v1/orders", "POST", &spec.Operation{
		Summary: "Create order",
		RequestBody: &spec.RequestBody{
			Content: map[string]spec.MediaType{
				"application/json": {Schema: &spec.Schema{Ref: "#/components/schemas/CreateOrderReq"}},
			},
		},
	})
	newSpec.AddOperation("/api/v1/refunds", "POST", &spec.Operation{
		Summary: "Create refund",
		RequestBody: &spec.RequestBody{
			Content: map[string]spec.MediaType{
				"application/json": {
					Schema: &spec.Schema{
						Type: "object",
						Properties: map[string]*spec.Schema{
							"orderId": {Type: "string"},
						},
					},
				},
			},
		},
	})

	d := diff.CompareSpecs("HEAD", oldSpec, newSpec)
	if !d.Available {
		t.Fatalf("expected Available=true, got message=%q", d.Message)
	}
	orderDiff, ok := d.Endpoints["POST /api/v1/orders"]
	if !ok {
		t.Fatalf("expected diff for POST /api/v1/orders")
	}
	if orderDiff.Status != "modified" {
		t.Errorf("expected modified status, got %s", orderDiff.Status)
	}
	if len(orderDiff.Changes) != 3 {
		t.Fatalf("expected 3 field changes (amount, legacyCode, phone), got %d: %+v", len(orderDiff.Changes), orderDiff.Changes)
	}

	oldMap, _ := orderDiff.OldModel.(map[string]any)
	newMap, _ := orderDiff.NewModel.(map[string]any)
	if oldMap["legacyCode"] == nil || newMap["phone"] != "+919876543210" {
		t.Errorf("unexpected old/new model payloads: old=%+v new=%+v", oldMap, newMap)
	}

	if refundDiff, ok := d.Endpoints["POST /api/v1/refunds"]; !ok || refundDiff.Status != "added" {
		t.Errorf("expected POST /api/v1/refunds to have status added, got %+v", refundDiff)
	}
}

func TestComputeGitModelDiffWithGoRepo(t *testing.T) {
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

	if err := os.WriteFile(filepath.Join(dir, "go.mod"), []byte("module example.com/orders\n\ngo 1.24\n"), 0644); err != nil {
		t.Fatal(err)
	}

	initialGo := `package main

import "github.com/gin-gonic/gin"

type CreateOrderReq struct {
	Email string ` + "`json:\"email\"`" + `
}

func createOrder(c *gin.Context) {
	var req CreateOrderReq
	_ = c.ShouldBindJSON(&req)
	c.JSON(201, req)
}

func main() {
	r := gin.Default()
	r.POST("/orders", createOrder)
}
`
	if err := os.WriteFile(filepath.Join(dir, "main.go"), []byte(initialGo), 0644); err != nil {
		t.Fatal(err)
	}
	runGit("add", ".")
	runGit("commit", "-m", "initial")

	updatedGo := `package main

import "github.com/gin-gonic/gin"

type CreateOrderReq struct {
	Email  string ` + "`json:\"email\"`" + `
	Amount int    ` + "`json:\"amount\"`" + `
}

func createOrder(c *gin.Context) {
	var req CreateOrderReq
	_ = c.ShouldBindJSON(&req)
	c.JSON(201, req)
}

func main() {
	r := gin.Default()
	r.POST("/orders", createOrder)
}
`
	if err := os.WriteFile(filepath.Join(dir, "main.go"), []byte(updatedGo), 0644); err != nil {
		t.Fatal(err)
	}

	scanRes, err := scanner.Scan(scanner.ScanOptions{RootDir: dir, Framework: "go"})
	if err != nil {
		t.Fatalf("scanner.Scan failed: %v", err)
	}

	d := diff.ComputeGitModelDiff(dir, "HEAD", scanRes.Spec, func(snapDir string) (*spec.OpenAPISpec, error) {
		res, err := scanner.Scan(scanner.ScanOptions{RootDir: snapDir, Framework: "go"})
		if err != nil {
			return nil, err
		}
		return res.Spec, nil
	})

	if !d.Available {
		t.Fatalf("expected Available=true, got message=%q", d.Message)
	}
	epDiff, ok := d.Endpoints["POST /orders"]
	if !ok {
		t.Fatalf("expected POST /orders diff, got %+v", d.Endpoints)
	}
	if epDiff.Status != "modified" || len(epDiff.Changes) != 1 || epDiff.Changes[0].Path != "amount" || epDiff.Changes[0].Kind != "added" {
		t.Errorf("unexpected endpoint diff: %+v", epDiff)
	}
}
