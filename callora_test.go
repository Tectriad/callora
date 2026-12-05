package callora_test

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/Tectriad/callora"
)

func TestCalloraHandler(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()

	r.GET("/callora/*any", callora.Handler(
		callora.WithTitle("Test Callora"),
		callora.WithSpecURL("/swagger/doc.json"),
	))

	// 1. Trailing slash request renders HTML UI
	req, _ := http.NewRequest("GET", "/callora/", nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", w.Code)
	}

	contentType := w.Header().Get("Content-Type")
	if !strings.Contains(contentType, "text/html") {
		t.Errorf("expected text/html content-type, got %s", contentType)
	}

	body := w.Body.String()
	if !strings.Contains(body, "Test Callora") {
		t.Errorf("expected rendered page to contain custom title 'Test Callora'")
	}
	if !strings.Contains(body, "Callora") {
		t.Errorf("expected rendered page to contain 'Callora'")
	}
	if strings.Contains(strings.ToLower(body), "fairlead") {
		t.Errorf("expected no fairlead branding in rendered UI")
	}

	// 2. Request without trailing slash redirects
	reqRedirect, _ := http.NewRequest("GET", "/callora", nil)
	wRedirect := httptest.NewRecorder()
	r.ServeHTTP(wRedirect, reqRedirect)

	if wRedirect.Code != http.StatusMovedPermanently {
		t.Fatalf("expected status 301, got %d", wRedirect.Code)
	}
}

func TestCalloraWithSpecData(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()

	mockSpec := []byte(`{"openapi":"3.0.3","info":{"title":"Mock API","version":"1.0.0"}}`)

	r.GET("/docs/*any", callora.Handler(
		callora.WithSpecData(mockSpec),
	))

	for _, endpoint := range []string{"/docs/callora.json", "/docs/spec.json", "/docs/openapi.json"} {
		req, _ := http.NewRequest("GET", endpoint, nil)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)

		if w.Code != http.StatusOK {
			t.Fatalf("expected status 200 for %s, got %d", endpoint, w.Code)
		}
		if !strings.Contains(w.Header().Get("Content-Type"), "application/json") {
			t.Errorf("expected application/json content-type for %s, got %s", endpoint, w.Header().Get("Content-Type"))
		}
		if !strings.Contains(w.Body.String(), "Mock API") {
			t.Errorf("expected body for %s to contain spec data", endpoint)
		}
	}
}

func TestCalloraWithDocFunc(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()

	mockDocFunc := func() string {
		return `{"openapi":"3.0.3","info":{"title":"DocFunc API","version":"2.0.0"}}`
	}

	callora.Register(r, "/api-docs", callora.Config{
		DocFunc: mockDocFunc,
	})

	reqCallora, _ := http.NewRequest("GET", "/api-docs/callora.json", nil)
	wCallora := httptest.NewRecorder()
	r.ServeHTTP(wCallora, reqCallora)

	if wCallora.Code != http.StatusOK {
		t.Fatalf("expected status 200 for /api-docs/callora.json, got %d", wCallora.Code)
	}
	if !strings.Contains(wCallora.Body.String(), "DocFunc API") {
		t.Errorf("expected body to contain generated doc from callora.json")
	}
}

func TestCalloraRegister(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()

	callora.Register(r, "/api-studio", callora.Config{
		Title: "Registered Studio",
	})

	req, _ := http.NewRequest("GET", "/api-studio/", nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", w.Code)
	}
	if !strings.Contains(w.Body.String(), "Registered Studio") {
		t.Errorf("expected page to contain registered title")
	}
}

func TestCalloraHTTPHandlerAndRenderHTML(t *testing.T) {
	handler := callora.HTTPHandler(callora.Config{
		Title:   "Standard HTTP Callora",
		SpecURL: "/openapi.json",
		Theme:   "light",
	})

	req, _ := http.NewRequest("GET", "/", nil)
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", w.Code)
	}
	if !strings.Contains(w.Body.String(), "Standard HTTP Callora") {
		t.Errorf("expected page to contain title")
	}

	rendered, err := callora.RenderHTML(callora.Config{
		Title:   "Static Bundle",
		SpecURL: "./callora.json",
	})
	if err != nil {
		t.Fatalf("RenderHTML failed: %v", err)
	}
	if !strings.Contains(string(rendered), "Static Bundle") ||
		(!strings.Contains(string(rendered), "./callora.json") && !strings.Contains(string(rendered), `.\/callora.json`)) {
		t.Errorf("expected rendered HTML to contain static bundle config")
	}

	// Verify split static assets are served by Gin Handler
	gin.SetMode(gin.TestMode)
	r := gin.New()
	callora.Register(r, "/callora")
	for _, tc := range []struct {
		path        string
		contentType string
	}{
		{"/callora/styles.css", "text/css"},
		{"/callora/app.js", "application/javascript"},
		{"/callora/vendor/lucide.min.js", "application/javascript"},
		{"/callora/vendor/lottie_light.min.js", "application/javascript"},
		{"/callora/assets/logo.json", "application/json"},
		{"/callora/assets/logo.png", "image/png"},
		{"/callora/callora-diff.json", "application/json"},
	} {
		assetReq, _ := http.NewRequest("GET", tc.path, nil)
		assetW := httptest.NewRecorder()
		r.ServeHTTP(assetW, assetReq)
		if assetW.Code != http.StatusOK {
			t.Fatalf("expected 200 for %s, got %d", tc.path, assetW.Code)
		}
		if !strings.Contains(assetW.Header().Get("Content-Type"), tc.contentType) {
			t.Errorf("expected %s for %s, got %s", tc.contentType, tc.path, assetW.Header().Get("Content-Type"))
		}
	}

	// Verify Send button has no icon
	if strings.Contains(string(rendered), `data-lucide="play"`) {
		t.Errorf("expected Send button to have no play icon")
	}

	// Verify WriteStaticUI writes all split assets including logo.json, PNG logo and callora-diff.json
	outDir := t.TempDir()
	if err := callora.WriteStaticUI(outDir, callora.Config{
		Title:    "Split UI",
		SpecURL:  "./callora.json",
		DiffURL:  "./callora-diff.json",
		DiffData: []byte(`{"available":true,"endpoints":{}}`),
		Watch:    true,
	}); err != nil {
		t.Fatalf("WriteStaticUI failed: %v", err)
	}
	for _, rel := range []string{"index.html", "styles.css", "app.js", "vendor/lucide.min.js", "vendor/lottie_light.min.js", "assets/logo.json", "assets/logo.png", "callora-diff.json"} {
		if _, err := os.Stat(filepath.Join(outDir, rel)); err != nil {
			t.Errorf("expected %s to be written by WriteStaticUI: %v", rel, err)
		}
	}
}
