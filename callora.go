package callora

import (
	"bytes"
	"embed"
	"html/template"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/gin-gonic/gin"
)

//go:embed ui assets
var uiFS embed.FS

var parsedTemplate = template.Must(template.New("index.html").Delims("[[", "]]").ParseFS(uiFS, "ui/index.html"))

// Config defines the configuration parameters for the Callora API Studio UI.
type Config struct {
	// Title of the web application shown in the browser tab.
	Title string `json:"title"`
	// SpecURL is the URL where Callora/OpenAPI JSON can be fetched (default: "/callora/callora.json").
	SpecURL string `json:"specUrl"`
	// DiffURL is the URL where Git model diff JSON can be fetched (default: "/callora/callora-diff.json").
	DiffURL string `json:"diffUrl"`
	// BasePath is the route mount path (default: "/callora").
	BasePath string `json:"basePath"`
	// SpecData allows embedding raw Callora/OpenAPI JSON spec directly.
	SpecData []byte `json:"-"`
	// DocFunc allows passing a generator function for the spec (e.g. docs.ReadDoc).
	DocFunc func() string `json:"-"`
	// DiffData allows embedding precomputed Git model diff JSON directly.
	DiffData []byte `json:"-"`
	// DiffFunc dynamically computes or reads Git model diff JSON.
	DiffFunc func() string `json:"-"`
	// Theme can be "dark" or "light" (default: "dark").
	Theme string `json:"theme"`
	// Watch enables live SSE spec updates in the UI when served with `callora serve --watch`.
	Watch bool `json:"watch"`
	// EventsHandler serves Server-Sent Events (SSE) notifications when Watch is enabled.
	EventsHandler http.Handler `json:"-"`
}

// Option configures Callora.
type Option func(*Config)

// WithTitle sets the custom page title.
func WithTitle(title string) Option {
	return func(c *Config) {
		c.Title = title
	}
}

// WithSpecURL sets the custom Callora/OpenAPI specification URL.
func WithSpecURL(specURL string) Option {
	return func(c *Config) {
		c.SpecURL = specURL
	}
}

// WithSpecData embeds raw OpenAPI/Callora spec JSON directly.
func WithSpecData(data []byte) Option {
	return func(c *Config) {
		c.SpecData = data
	}
}

// WithDoc sets a function that generates the OpenAPI/Callora spec (e.g. docs.ReadDoc).
func WithDoc(docFunc func() string) Option {
	return func(c *Config) {
		c.DocFunc = docFunc
	}
}

// WithTheme sets the initial theme ("dark" or "light").
func WithTheme(theme string) Option {
	return func(c *Config) {
		c.Theme = theme
	}
}

// WithDiffURL sets the URL for fetching Git model diff JSON.
func WithDiffURL(diffURL string) Option {
	return func(c *Config) {
		c.DiffURL = diffURL
	}
}

// WithDiffData embeds raw Git model diff JSON directly.
func WithDiffData(data []byte) Option {
	return func(c *Config) {
		c.DiffData = data
	}
}

// WithDiffFunc sets a dynamic provider for Git model diff JSON.
func WithDiffFunc(diffFunc func() string) Option {
	return func(c *Config) {
		c.DiffFunc = diffFunc
	}
}

// WithWatch enables live SSE reload mode in the rendered UI.
func WithWatch(watch bool) Option {
	return func(c *Config) {
		c.Watch = watch
	}
}

// WithEventsHandler sets the HTTP handler for the SSE `/events` endpoint.
func WithEventsHandler(h http.Handler) Option {
	return func(c *Config) {
		c.EventsHandler = h
	}
}

func defaultConfig() Config {
	return Config{
		Title:    "Callora | API Studio",
		SpecURL:  "/callora/callora.json",
		DiffURL:  "/callora/callora-diff.json",
		BasePath: "/callora",
		Theme:    "",
	}
}

func normalizeConfig(cfg Config) Config {
	def := defaultConfig()
	if cfg.Title == "" {
		cfg.Title = def.Title
	}
	if cfg.BasePath == "" {
		cfg.BasePath = def.BasePath
	}
	if cfg.DocFunc != nil && len(cfg.SpecData) == 0 {
		cfg.SpecData = []byte(cfg.DocFunc())
	}
	base := strings.TrimRight(cfg.BasePath, "/")
	if cfg.SpecURL == "" {
		if base == "" {
			cfg.SpecURL = "/callora.json"
		} else {
			cfg.SpecURL = base + "/callora.json"
		}
	}
	if cfg.DiffURL == "" {
		if base == "" {
			cfg.DiffURL = "/callora-diff.json"
		} else {
			cfg.DiffURL = base + "/callora-diff.json"
		}
	}
	return cfg
}

// IndexHTML returns the raw embedded Callora ui/index.html template bytes.
func IndexHTML() []byte {
	data, err := fs.ReadFile(uiFS, "ui/index.html")
	if err != nil {
		return nil
	}
	return data
}

// RenderHTML renders ui/index.html with the provided configuration.
func RenderHTML(cfg Config) ([]byte, error) {
	cfg = normalizeConfig(cfg)
	var buf bytes.Buffer
	if err := parsedTemplate.ExecuteTemplate(&buf, "index.html", cfg); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// WriteStaticUI writes the split UI assets (index.html, styles.css, app.js, vendor/*, assets/logo.json, assets/logo.png)
// into targetDir so non-Go frameworks can serve Callora statically.
func WriteStaticUI(targetDir string, cfg Config) error {
	rendered, err := RenderHTML(cfg)
	if err != nil {
		return err
	}
	for _, sub := range []string{"vendor", "assets"} {
		if err := os.MkdirAll(filepath.Join(targetDir, sub), 0755); err != nil {
			return err
		}
	}
	if err := os.WriteFile(filepath.Join(targetDir, "index.html"), rendered, 0644); err != nil {
		return err
	}
	uiFiles := []string{"styles.css", "app.js", "vendor/lucide.min.js", "vendor/lottie_light.min.js"}
	for _, rel := range uiFiles {
		data, err := fs.ReadFile(uiFS, "ui/"+rel)
		if err != nil {
			return err
		}
		if err := os.WriteFile(filepath.Join(targetDir, filepath.FromSlash(rel)), data, 0644); err != nil {
			return err
		}
	}
	for _, asset := range []string{"logo.png", "logo.json"} {
		assetData, err := fs.ReadFile(uiFS, "assets/"+asset)
		if err != nil {
			return err
		}
		if err := os.WriteFile(filepath.Join(targetDir, "assets", asset), assetData, 0644); err != nil {
			return err
		}
	}
	if cfg.DiffFunc != nil && len(cfg.DiffData) == 0 {
		cfg.DiffData = []byte(cfg.DiffFunc())
	}
	if len(cfg.DiffData) > 0 {
		if err := os.WriteFile(filepath.Join(targetDir, "callora-diff.json"), cfg.DiffData, 0644); err != nil {
			return err
		}
	}
	return nil
}

func isSpecRequest(reqPath string) bool {
	return strings.HasSuffix(reqPath, "/callora.json") ||
		strings.HasSuffix(reqPath, "/spec.json") ||
		strings.HasSuffix(reqPath, "/doc.json") ||
		strings.HasSuffix(reqPath, "/openapi.json")
}

func isDiffRequest(reqPath string) bool {
	return strings.HasSuffix(reqPath, "/callora-diff.json")
}

func isEventsRequest(reqPath string) bool {
	return strings.HasSuffix(reqPath, "/events")
}

func tryServeStaticAsset(reqPath string) (string, []byte, bool) {
	switch {
	case strings.HasSuffix(reqPath, "/styles.css"):
		data, err := fs.ReadFile(uiFS, "ui/styles.css")
		return "text/css; charset=utf-8", data, err == nil
	case strings.HasSuffix(reqPath, "/vendor/lucide.min.js"):
		data, err := fs.ReadFile(uiFS, "ui/vendor/lucide.min.js")
		return "application/javascript; charset=utf-8", data, err == nil
	case strings.HasSuffix(reqPath, "/vendor/lottie_light.min.js"):
		data, err := fs.ReadFile(uiFS, "ui/vendor/lottie_light.min.js")
		return "application/javascript; charset=utf-8", data, err == nil
	case strings.HasSuffix(reqPath, "/assets/logo.json"):
		data, err := fs.ReadFile(uiFS, "assets/logo.json")
		return "application/json; charset=utf-8", data, err == nil
	case strings.HasSuffix(reqPath, "/assets/logo.png"):
		data, err := fs.ReadFile(uiFS, "assets/logo.png")
		return "image/png", data, err == nil
	case strings.HasSuffix(reqPath, "/app.js"):
		data, err := fs.ReadFile(uiFS, "ui/app.js")
		return "application/javascript; charset=utf-8", data, err == nil
	default:
		return "", nil, false
	}
}

func resolveSpecData(cfg Config) []byte {
	if cfg.DocFunc != nil {
		if data := []byte(cfg.DocFunc()); len(data) > 0 {
			return data
		}
	}
	if len(cfg.SpecData) > 0 {
		return cfg.SpecData
	}
	candidates := []string{
		"docs/callora.json",
		"callora.json",
		"docs/swagger.json",
		"openapi.json",
		"src/main/resources/static/callora/callora.json",
	}
	for _, path := range candidates {
		if content, err := os.ReadFile(path); err == nil {
			return content
		}
	}
	return nil
}

func resolveDiffData(cfg Config) []byte {
	if cfg.DiffFunc != nil {
		if data := []byte(cfg.DiffFunc()); len(data) > 0 {
			return data
		}
	}
	if len(cfg.DiffData) > 0 {
		return cfg.DiffData
	}
	candidates := []string{
		"docs/callora-diff.json",
		"callora-diff.json",
		"src/main/resources/static/callora/callora-diff.json",
		"public/callora/callora-diff.json",
		"static/callora/callora-diff.json",
	}
	for _, path := range candidates {
		if content, err := os.ReadFile(path); err == nil {
			return content
		}
	}
	return []byte(`{"available":false,"endpoints":{}}`)
}

// Handler returns a Gin HandlerFunc for serving the Callora UI, static assets, and spec JSON.
func Handler(opts ...Option) gin.HandlerFunc {
	cfg := defaultConfig()
	for _, opt := range opts {
		opt(&cfg)
	}
	cfg = normalizeConfig(cfg)

	return func(c *gin.Context) {
		reqPath := c.Request.URL.Path

		if isSpecRequest(reqPath) {
			if specData := resolveSpecData(cfg); len(specData) > 0 {
				c.Header("Cache-Control", "no-store")
				c.Data(http.StatusOK, "application/json; charset=utf-8", specData)
				return
			}
			c.JSON(http.StatusNotFound, gin.H{
				"error": "callora specification not found. Run 'callora init' or configure SpecData/DocFunc.",
			})
			return
		}

		if isDiffRequest(reqPath) {
			c.Header("Cache-Control", "no-store")
			c.Data(http.StatusOK, "application/json; charset=utf-8", resolveDiffData(cfg))
			return
		}

		if isEventsRequest(reqPath) {
			if cfg.EventsHandler != nil {
				cfg.EventsHandler.ServeHTTP(c.Writer, c.Request)
				return
			}
			c.Status(http.StatusNoContent)
			return
		}

		if contentType, assetData, ok := tryServeStaticAsset(reqPath); ok {
			c.Data(http.StatusOK, contentType, assetData)
			return
		}

		// Redirect base path without trailing slash so relative asset links work cleanly.
		if !strings.HasSuffix(reqPath, "/") && !strings.HasSuffix(reqPath, ".html") &&
			!strings.HasSuffix(reqPath, ".json") && !strings.HasSuffix(reqPath, ".css") && !strings.HasSuffix(reqPath, ".js") {
			c.Redirect(http.StatusMovedPermanently, reqPath+"/")
			return
		}

		rendered, err := RenderHTML(cfg)
		if err != nil {
			c.String(http.StatusInternalServerError, "Failed to render Callora UI: %v", err)
			return
		}

		c.Data(http.StatusOK, "text/html; charset=utf-8", rendered)
	}
}

// WrapHandler creates a quick Gin handler with an optional custom specURL.
func WrapHandler(specURL ...string) gin.HandlerFunc {
	var opts []Option
	if len(specURL) > 0 && specURL[0] != "" {
		opts = append(opts, WithSpecURL(specURL[0]))
	}
	return Handler(opts...)
}

// Register mounts Callora UI, static assets, and spec routes on a Gin Engine at relativePath (e.g. "/callora").
func Register(r *gin.Engine, relativePath string, configs ...Config) {
	cfg := defaultConfig()
	if len(configs) > 0 {
		cfg = configs[0]
	}
	if relativePath != "" {
		cfg.BasePath = relativePath
	}
	cfg = normalizeConfig(cfg)

	baseClean := strings.TrimRight(cfg.BasePath, "/")
	if baseClean == "" {
		baseClean = "/callora"
	}
	routePattern := baseClean + "/*any"
	opts := []Option{
		WithTitle(cfg.Title),
		WithSpecURL(cfg.SpecURL),
		WithDiffURL(cfg.DiffURL),
		WithTheme(cfg.Theme),
		WithWatch(cfg.Watch),
	}
	if len(cfg.SpecData) > 0 {
		opts = append(opts, WithSpecData(cfg.SpecData))
	}
	if cfg.DocFunc != nil {
		opts = append(opts, WithDoc(cfg.DocFunc))
	}
	if len(cfg.DiffData) > 0 {
		opts = append(opts, WithDiffData(cfg.DiffData))
	}
	if cfg.DiffFunc != nil {
		opts = append(opts, WithDiffFunc(cfg.DiffFunc))
	}
	if cfg.EventsHandler != nil {
		opts = append(opts, WithEventsHandler(cfg.EventsHandler))
	}

	handler := Handler(opts...)
	r.GET(baseClean, handler)
	r.GET(routePattern, handler)
}

// HTTPHandler returns a standard net/http Handler for non-Gin Go servers and the standalone CLI.
func HTTPHandler(cfg Config) http.Handler {
	cfg = normalizeConfig(cfg)

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		reqPath := r.URL.Path

		if isSpecRequest(reqPath) {
			if specData := resolveSpecData(cfg); len(specData) > 0 {
				w.Header().Set("Content-Type", "application/json; charset=utf-8")
				w.Header().Set("Cache-Control", "no-store")
				w.WriteHeader(http.StatusOK)
				_, _ = w.Write(specData)
				return
			}
			http.Error(w, "callora specification not found", http.StatusNotFound)
			return
		}

		if isDiffRequest(reqPath) {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.Header().Set("Cache-Control", "no-store")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(resolveDiffData(cfg))
			return
		}

		if isEventsRequest(reqPath) {
			if cfg.EventsHandler != nil {
				cfg.EventsHandler.ServeHTTP(w, r)
				return
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}

		if contentType, assetData, ok := tryServeStaticAsset(reqPath); ok {
			w.Header().Set("Content-Type", contentType)
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(assetData)
			return
		}

		rendered, err := RenderHTML(cfg)
		if err != nil {
			http.Error(w, "Failed to render Callora UI: "+err.Error(), http.StatusInternalServerError)
			return
		}

		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(rendered)
	})
}
