package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/Tectriad/callora"
	"github.com/Tectriad/callora/internal/diff"
	"github.com/Tectriad/callora/internal/scanner"
	"github.com/Tectriad/callora/internal/spec"
)

const version = "1.0.0"

func main() {
	if len(os.Args) < 2 {
		printUsage()
		return
	}

	switch os.Args[1] {
	case "init":
		runInit(os.Args[2:])
	case "serve":
		runServe(os.Args[2:])
	case "detect":
		runDetect(os.Args[2:])
	case "version", "--version", "-v":
		fmt.Printf("Callora CLI v%s\n", version)
	case "help", "--help", "-h":
		printUsage()
	default:
		fmt.Printf("Unknown command: %s\n\n", os.Args[1])
		printUsage()
		os.Exit(1)
	}
}

func printUsage() {
	fmt.Println(`Callora CLI - Multi-Framework API Studio & OpenAPI Generator

Usage:
  callora <command> [flags]

Commands:
  init      Analyze backend source code, generate callora.json + Git model diff, and optionally watch on save
  serve     Serve the common Callora UI standalone (supports --watch for Ctrl+S auto-regenerate & live reload)
  detect    Detect the backend framework and preview discovered endpoints
  version   Display Callora CLI version
  help      Display help information

Supported Frameworks (--framework):
  auto      Auto-detect project stack (default)
  go        Go (Gin, Echo, Fiber, Chi, net/http, swaggo comments)
  spring    Java / Kotlin Spring Boot (@RestController, @*Mapping, DTOs/records)
  node      Node.js / TypeScript (Express, Fastify, NestJS)
  python    Python (FastAPI, Flask, Pydantic)
  openapi   Import existing openapi.json, swagger.json, or openapi.yaml

Examples:
  callora init
  callora init --watch
  callora init --framework spring --ui --diff-base main
  callora init --framework go --out docs/callora.json
  callora serve --watch --port 8085
  callora serve --file docs/callora.json --port 8085
  callora serve --url http://localhost:8080/v3/api-docs --port 8085`)
}

type initOptions struct {
	dir        string
	framework  string
	out        string
	title      string
	apiVersion string
	baseURL    string
	bundleUI   string
	goDocs     string
	theme      string
	enableDiff bool
	diffBase   string
	watchUI    bool
}

type initOutput struct {
	result        *scanner.ScanResult
	specOutPath   string
	diffOutPath   string
	docsGoPath    string
	bundledUI     bool
	specBytes     []byte
	diffBytes     []byte
	specDiff      *diff.SpecDiff
	generatedExcl []string
}

func runInit(args []string) {
	fs := flag.NewFlagSet("init", flag.ExitOnError)
	dir := fs.String("dir", ".", "Root directory of the backend project")
	framework := fs.String("framework", "auto", "Backend framework (auto, go, spring, node, python, openapi)")
	out := fs.String("out", "", "Output path for generated callora.json (auto-resolved if empty)")
	title := fs.String("title", "", "Custom API title in generated spec and UI")
	apiVersion := fs.String("version", "", "API version override (default: 1.0.0)")
	baseURL := fs.String("base-url", "", "Default server base URL (e.g. http://localhost:8080)")
	bundleUI := fs.String("ui", "auto", "Bundle common index.html next to callora.json (auto, true, false)")
	goDocs := fs.String("go-docs", "auto", "Generate Go docs.go wrapper embedding callora.json (auto, true, false)")
	theme := fs.String("theme", "", "Initial UI theme when bundling index.html (auto, dark, light)")
	enableDiff := fs.Bool("diff", true, "Generate Git request-model diff (callora-diff.json) against --diff-base")
	diffBase := fs.String("diff-base", "HEAD", "Git ref to compare request models against (e.g. HEAD, main)")
	watch := fs.Bool("watch", false, "Watch project files and auto-regenerate callora.json + Git diff on save")
	_ = fs.Parse(args)

	opts := initOptions{
		dir:        *dir,
		framework:  *framework,
		out:        *out,
		title:      *title,
		apiVersion: *apiVersion,
		baseURL:    *baseURL,
		bundleUI:   *bundleUI,
		goDocs:     *goDocs,
		theme:      *theme,
		enableDiff: *enableDiff,
		diffBase:   *diffBase,
	}

	fmt.Printf("[callora] Scanning project at %s (framework: %s)...\n", opts.dir, opts.framework)
	outRes, err := executeInitOnce(opts, false)
	if err != nil {
		log.Fatalf("[error] %v", err)
	}

	printInitSummary(outRes)
	printNextSteps(outRes.result, outRes.specOutPath, outRes.docsGoPath, outRes.bundledUI)

	if !*watch {
		return
	}

	fmt.Printf("\n[watch] Watching %s for changes (Ctrl+S / autosave). Press Ctrl+C to stop.\n", opts.dir)
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	watchProjectLoop(ctx, opts.dir, outRes.generatedExcl, func() {
		fmt.Printf("\n[watch] Change detected at %s — regenerating...\n", time.Now().Format("15:04:05"))
		nextOut, err := executeInitOnce(opts, false)
		if err != nil {
			fmt.Printf("[watch] Regeneration error: %v\n", err)
			return
		}
		printInitSummary(nextOut)
	})
}

func executeInitOnce(opts initOptions, watchUI bool) (*initOutput, error) {
	res, err := scanner.Scan(scanner.ScanOptions{
		RootDir:   opts.dir,
		Framework: opts.framework,
		Title:     opts.title,
		Version:   opts.apiVersion,
		BaseURL:   opts.baseURL,
	})
	if err != nil {
		return nil, err
	}

	shouldBundleUI := resolveAutoBool(opts.bundleUI, res.DetectedFramework != scanner.FrameworkGo)

	specOutPath := opts.out
	if specOutPath == "" {
		if shouldBundleUI {
			specOutPath = filepath.Join(opts.dir, res.DefaultSpecPath)
		} else {
			specOutPath = filepath.Join(opts.dir, "docs", "callora.json")
		}
	}

	outDir := filepath.Dir(specOutPath)
	if err := os.MkdirAll(outDir, 0755); err != nil {
		return nil, fmt.Errorf("failed to create output directory: %w", err)
	}

	var specBytes []byte
	if len(res.RawJSON) > 0 && opts.title == "" && opts.apiVersion == "" && opts.baseURL == "" {
		specBytes = res.RawJSON
	} else {
		specBytes, err = res.Spec.ToJSON()
		if err != nil {
			return nil, fmt.Errorf("failed to serialize spec: %w", err)
		}
	}

	if err := os.WriteFile(specOutPath, specBytes, 0644); err != nil {
		return nil, fmt.Errorf("failed to write %s: %w", specOutPath, err)
	}

	var (
		specDiff    *diff.SpecDiff
		diffBytes   []byte
		diffOutPath string
	)
	if opts.enableDiff {
		specDiff = diff.ComputeGitModelDiff(opts.dir, opts.diffBase, res.Spec, func(snapDir string) (*spec.OpenAPISpec, error) {
			snapRes, err := scanner.Scan(scanner.ScanOptions{
				RootDir:   snapDir,
				Framework: opts.framework,
				Title:     opts.title,
				Version:   opts.apiVersion,
				BaseURL:   opts.baseURL,
			})
			if err != nil {
				return nil, err
			}
			return snapRes.Spec, nil
		})
		if b, err := specDiff.ToJSON(); err == nil {
			diffBytes = b
			diffOutPath = filepath.Join(outDir, "callora-diff.json")
			if err := os.WriteFile(diffOutPath, diffBytes, 0644); err != nil {
				return nil, fmt.Errorf("failed to write %s: %w", diffOutPath, err)
			}
		}
	}

	shouldWriteGoDocs := resolveAutoBool(opts.goDocs, res.DetectedFramework == scanner.FrameworkGo)
	var docsGoPath string
	if shouldWriteGoDocs {
		docsGoPath, err = writeGoDocsFile(specOutPath)
		if err != nil {
			return nil, fmt.Errorf("failed to generate docs.go: %w", err)
		}
	}

	if shouldBundleUI {
		uiTitle := res.Spec.Info.Title
		if uiTitle == "" {
			uiTitle = "Callora | API Studio"
		} else if !strings.Contains(strings.ToLower(uiTitle), "callora") {
			uiTitle = uiTitle + " | Callora"
		}
		if err := callora.WriteStaticUI(outDir, callora.Config{
			Title:    uiTitle,
			SpecURL:  "./" + filepath.Base(specOutPath),
			DiffURL:  "./callora-diff.json",
			DiffData: diffBytes,
			BasePath: "/",
			Theme:    opts.theme,
			Watch:    watchUI,
		}); err != nil {
			return nil, fmt.Errorf("failed to bundle Callora UI: %w", err)
		}
	}

	excl := collectGeneratedExclusions(specOutPath, diffOutPath, docsGoPath, shouldBundleUI, outDir)
	return &initOutput{
		result:        res,
		specOutPath:   specOutPath,
		diffOutPath:   diffOutPath,
		docsGoPath:    docsGoPath,
		bundledUI:     shouldBundleUI,
		specBytes:     specBytes,
		diffBytes:     diffBytes,
		specDiff:      specDiff,
		generatedExcl: excl,
	}, nil
}

func resolveAutoBool(raw string, autoDefault bool) bool {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "true", "1", "yes":
		return true
	case "false", "0", "no":
		return false
	default:
		return autoDefault
	}
}

func collectGeneratedExclusions(specOutPath, diffOutPath, docsGoPath string, bundledUI bool, outDir string) []string {
	candidates := []string{specOutPath, diffOutPath, docsGoPath}
	if bundledUI {
		candidates = append(candidates,
			filepath.Join(outDir, "index.html"),
			filepath.Join(outDir, "styles.css"),
			filepath.Join(outDir, "app.js"),
			filepath.Join(outDir, "vendor"),
			filepath.Join(outDir, "assets"),
		)
	}
	var out []string
	for _, p := range candidates {
		if p == "" {
			continue
		}
		if abs, err := filepath.Abs(p); err == nil {
			out = append(out, abs)
		}
	}
	return out
}

func printInitSummary(outRes *initOutput) {
	res := outRes.result
	fmt.Printf("[ok] Detected %s (%s) — scanned %d files, found %d endpoints, %d schemas\n",
		res.SubFramework, res.DetectedFramework, res.FilesScanned, res.EndpointCount, res.SchemaCount)
	fmt.Printf("[ok] Generated %s\n", outRes.specOutPath)
	if outRes.diffOutPath != "" && outRes.specDiff != nil {
		if outRes.specDiff.Available {
			fmt.Printf("[ok] Generated %s (Git %s: %d endpoint model change(s))\n",
				outRes.diffOutPath, outRes.specDiff.BaseRef, len(outRes.specDiff.Endpoints))
		} else {
			fmt.Printf("[info] Git model diff skipped (%s)\n", outRes.specDiff.Message)
		}
	}
	if outRes.docsGoPath != "" {
		fmt.Printf("[ok] Generated %s\n", outRes.docsGoPath)
	}
	if outRes.bundledUI {
		fmt.Printf("[ok] Bundled common Callora UI at %s\n", filepath.Join(filepath.Dir(outRes.specOutPath), "index.html"))
	}
}

func writeGoDocsFile(specOutPath string) (string, error) {
	specDir := filepath.Dir(specOutPath)
	specBase := filepath.Base(specOutPath)
	pkgName := sanitizeGoPackageName(filepath.Base(specDir))
	if pkgName == "" || pkgName == "." || pkgName == string(filepath.Separator) {
		pkgName = "docs"
	}
	docsGoPath := filepath.Join(specDir, "docs.go")
	content := fmt.Sprintf(`// Code generated by Callora CLI. DO NOT EDIT.

package %s

import _ "embed"

//go:embed %s
var calloraDoc string

// DocInfo exposes ReadDoc for Callora's Config.DocFunc.
type DocInfo struct{}

// ReadDoc returns the embedded Callora OpenAPI JSON specification.
func (DocInfo) ReadDoc() string {
	return calloraDoc
}

// SwaggerInfo provides drop-in compatibility for projects migrating from swaggo.
var SwaggerInfo = DocInfo{}

// CalloraInfo provides the Callora-native DocFunc target.
var CalloraInfo = DocInfo{}

// ReadDoc returns the embedded Callora OpenAPI JSON specification directly.
func ReadDoc() string {
	return calloraDoc
}
`, pkgName, specBase)

	if err := os.WriteFile(docsGoPath, []byte(content), 0644); err != nil {
		return "", err
	}
	return docsGoPath, nil
}

func sanitizeGoPackageName(name string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(name) {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9' && b.Len() > 0) || r == '_' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func runDetect(args []string) {
	fs := flag.NewFlagSet("detect", flag.ExitOnError)
	dir := fs.String("dir", ".", "Root directory to inspect")
	_ = fs.Parse(args)

	fw, sub := scanner.DetectFramework(*dir)
	if fw == "" {
		fmt.Printf("No supported backend framework detected in %s\n", *dir)
		os.Exit(1)
	}

	res, err := scanner.Scan(scanner.ScanOptions{RootDir: *dir, Framework: fw})
	if err != nil {
		log.Fatalf("[error] %v", err)
	}

	fmt.Printf("Framework : %s (%s)\n", sub, fw)
	fmt.Printf("Files     : %d\n", res.FilesScanned)
	fmt.Printf("Endpoints : %d\n", res.EndpointCount)
	fmt.Printf("Schemas   : %d\n", res.SchemaCount)
	fmt.Printf("Default   : %s\n", res.DefaultSpecPath)
}

func runServe(args []string) {
	fs := flag.NewFlagSet("serve", flag.ExitOnError)
	file := fs.String("file", "", "Path to callora.json or OpenAPI/Swagger JSON file")
	specURL := fs.String("url", "", "Remote OpenAPI/Swagger JSON URL (e.g. http://localhost:8080/v3/api-docs)")
	port := fs.String("port", "8085", "Port to serve standalone Callora UI")
	title := fs.String("title", "Callora | API Studio", "Web page title")
	theme := fs.String("theme", "", "Initial UI theme (auto, dark, light)")
	dir := fs.String("dir", ".", "Root directory of the backend project (used with --watch and Git diff)")
	framework := fs.String("framework", "auto", "Backend framework when running with --watch")
	watch := fs.Bool("watch", false, "Watch source files, auto-regenerate callora.json + Git diff, and live-reload UI")
	enableDiff := fs.Bool("diff", true, "Serve or compute Git model diff (callora-diff.json)")
	diffBase := fs.String("diff-base", "HEAD", "Git ref to compare request models against (e.g. HEAD, main)")
	_ = fs.Parse(args)

	var (
		handler     http.Handler
		sourceLabel string
	)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if *specURL != "" {
		sourceLabel = *specURL
		client := &http.Client{Timeout: 10 * time.Second}
		handler = callora.HTTPHandler(callora.Config{
			Title:    *title,
			BasePath: "/",
			Theme:    *theme,
			DocFunc: func() string {
				resp, err := client.Get(*specURL)
				if err != nil {
					return ""
				}
				defer resp.Body.Close()
				b, err := io.ReadAll(resp.Body)
				if err != nil {
					return ""
				}
				return string(b)
			},
		})
	} else if *watch {
		opts := initOptions{
			dir:        *dir,
			framework:  *framework,
			out:        *file,
			title:      *title,
			bundleUI:   "false",
			goDocs:     "auto",
			theme:      *theme,
			enableDiff: *enableDiff,
			diffBase:   *diffBase,
		}
		if opts.title == "Callora | API Studio" {
			opts.title = ""
		}

		initial, err := executeInitOnce(opts, true)
		if err != nil {
			log.Fatalf("[error] Initial scan failed: %v", err)
		}
		printInitSummary(initial)
		sourceLabel = initial.specOutPath + " (watch + Git " + *diffBase + ")"

		var mu sync.RWMutex
		liveSpec := initial.specBytes
		liveDiff := initial.diffBytes
		hub := newSSEHub()

		go watchProjectLoop(ctx, *dir, initial.generatedExcl, func() {
			fmt.Printf("\n[watch] Change detected at %s — regenerating...\n", time.Now().Format("15:04:05"))
			updated, err := executeInitOnce(opts, true)
			if err != nil {
				fmt.Printf("[watch] Regeneration error: %v\n", err)
				return
			}
			mu.Lock()
			liveSpec = updated.specBytes
			liveDiff = updated.diffBytes
			mu.Unlock()
			printInitSummary(updated)
			hub.Broadcast(time.Now().UTC().Format(time.RFC3339))
		})

		handler = callora.HTTPHandler(callora.Config{
			Title:         *title,
			BasePath:      "/",
			Theme:         *theme,
			Watch:         true,
			EventsHandler: hub,
			DocFunc: func() string {
				mu.RLock()
				defer mu.RUnlock()
				return string(liveSpec)
			},
			DiffFunc: func() string {
				mu.RLock()
				defer mu.RUnlock()
				if len(liveDiff) == 0 {
					return `{"available":false,"endpoints":{}}`
				}
				return string(liveDiff)
			},
		})
	} else {
		filePath := *file
		if filePath == "" {
			filePath = findDefaultSpecFile()
		}
		if filePath == "" {
			log.Fatalf("[error] No spec file found. Run 'callora init' first or pass --file / --url.")
		}
		initialData, err := os.ReadFile(filePath)
		if err != nil {
			log.Fatalf("[error] Error reading spec file %s: %v", filePath, err)
		}
		sourceLabel = filePath
		siblingDiffPath := filepath.Join(filepath.Dir(filePath), "callora-diff.json")

		handler = callora.HTTPHandler(callora.Config{
			Title:    *title,
			SpecData: initialData,
			BasePath: "/",
			Theme:    *theme,
			DocFunc: func() string {
				if b, err := os.ReadFile(filePath); err == nil && len(b) > 0 {
					return string(b)
				}
				return string(initialData)
			},
			DiffFunc: func() string {
				if b, err := os.ReadFile(siblingDiffPath); err == nil && len(b) > 0 {
					return string(b)
				}
				if *enableDiff {
					if curSpec, err := os.ReadFile(filePath); err == nil {
						if res, scanErr := scanner.Scan(scanner.ScanOptions{RootDir: *dir, Framework: *framework}); scanErr == nil {
							_ = curSpec
							d := diff.ComputeGitModelDiff(*dir, *diffBase, res.Spec, func(snapDir string) (*spec.OpenAPISpec, error) {
								r, err := scanner.Scan(scanner.ScanOptions{RootDir: snapDir, Framework: *framework})
								if err != nil {
									return nil, err
								}
								return r.Spec, nil
							})
							if b, err := d.ToJSON(); err == nil {
								return string(b)
							}
						}
					}
				}
				return `{"available":false,"endpoints":{}}`
			},
		})
	}

	mux := http.NewServeMux()
	mux.Handle("/", handler)

	cleanPort := strings.TrimPrefix(*port, ":")
	addr := ":" + cleanPort
	srv := &http.Server{Addr: addr, Handler: mux}

	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = srv.Shutdown(shutdownCtx)
	}()

	fmt.Printf("\nCallora API Studio running at: http://localhost:%s/\n", cleanPort)
	fmt.Printf("Serving specification from   : %s\n", sourceLabel)
	fmt.Println("Press Ctrl+C to stop.")

	if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatalf("Server error: %v", err)
	}
}

func findDefaultSpecFile() string {
	for _, candidate := range []string{
		filepath.Join("docs", "callora.json"),
		"callora.json",
		filepath.Join("src", "main", "resources", "static", "callora", "callora.json"),
		filepath.Join("public", "callora", "callora.json"),
		filepath.Join("static", "callora", "callora.json"),
		filepath.Join("docs", "swagger.json"),
		"openapi.json",
	} {
		if _, err := os.Stat(candidate); err == nil {
			return candidate
		}
	}
	return ""
}

// sseHub broadcasts spec-updated events to connected Studio UI clients.
type sseHub struct {
	mu      sync.Mutex
	clients map[chan string]struct{}
}

func newSSEHub() *sseHub {
	return &sseHub{clients: make(map[chan string]struct{})}
}

func (h *sseHub) Broadcast(payload string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for ch := range h.clients {
		select {
		case ch <- payload:
		default:
		}
	}
}

func (h *sseHub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")

	ch := make(chan string, 4)
	h.mu.Lock()
	h.clients[ch] = struct{}{}
	h.mu.Unlock()
	defer func() {
		h.mu.Lock()
		delete(h.clients, ch)
		h.mu.Unlock()
	}()

	_, _ = fmt.Fprint(w, ": connected\n\n")
	flusher.Flush()

	for {
		select {
		case <-r.Context().Done():
			return
		case msg := <-ch:
			_, _ = fmt.Fprintf(w, "event: spec-updated\ndata: %s\n\n", msg)
			flusher.Flush()
		}
	}
}

func watchProjectLoop(ctx context.Context, rootDir string, excludePaths []string, onChange func()) {
	snapshot := collectSourceSnapshot(rootDir, excludePaths)
	ticker := time.NewTicker(350 * time.Millisecond)
	defer ticker.Stop()

	var pending bool
	var lastChange time.Time
	const debounce = 250 * time.Millisecond

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			current := collectSourceSnapshot(rootDir, excludePaths)
			if !snapshotsEqual(snapshot, current) {
				snapshot = current
				pending = true
				lastChange = time.Now()
				continue
			}
			if pending && time.Since(lastChange) >= debounce {
				pending = false
				onChange()
			}
		}
	}
}

func collectSourceSnapshot(rootDir string, excludePaths []string) map[string]string {
	state := make(map[string]string)
	absRoot, err := filepath.Abs(rootDir)
	if err != nil {
		absRoot = rootDir
	}

	isExcluded := func(absPath string) bool {
		for _, ex := range excludePaths {
			if absPath == ex || strings.HasPrefix(absPath, ex+string(filepath.Separator)) {
				return true
			}
		}
		return false
	}

	_ = filepath.WalkDir(absRoot, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if isExcluded(path) {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		name := d.Name()
		if d.IsDir() {
			switch name {
			case ".git", "node_modules", "dist", "target", "build", "vendor", ".idea", ".vscode", ".next":
				return filepath.SkipDir
			}
			return nil
		}
		if !isWatchedSourceFile(name) {
			return nil
		}
		if info, err := d.Info(); err == nil {
			state[path] = fmt.Sprintf("%d:%d", info.Size(), info.ModTime().UnixNano())
		}
		return nil
	})
	return state
}

func isWatchedSourceFile(name string) bool {
	if name == "go.mod" || name == "pom.xml" || name == "build.gradle" || name == "build.gradle.kts" || name == "package.json" || name == "pyproject.toml" || name == "requirements.txt" {
		return true
	}
	ext := strings.ToLower(filepath.Ext(name))
	switch ext {
	case ".go", ".java", ".kt", ".kts", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py", ".yaml", ".yml", ".json":
		return true
	default:
		return false
	}
}

func snapshotsEqual(a, b map[string]string) bool {
	if len(a) != len(b) {
		return false
	}
	for k, v := range a {
		if b[k] != v {
			return false
		}
	}
	return true
}

func printNextSteps(res *scanner.ScanResult, specOutPath, docsGoPath string, bundledUI bool) {
	fmt.Println("\nNext steps:")
	switch res.DetectedFramework {
	case scanner.FrameworkGo:
		fmt.Println("  1. Import Callora (and your generated docs package) in your Go router:")
		fmt.Println(`       import "github.com/Tectriad/callora"`)
		if docsGoPath != "" {
			fmt.Println(`       // with "<your-module>/docs":`)
			fmt.Println(`       callora.Register(r, "/callora", callora.Config{Title: "` + res.Spec.Info.Title + `", DocFunc: docs.ReadDoc})`)
		} else {
			fmt.Println(`       callora.Register(r, "/callora", callora.Config{Title: "` + res.Spec.Info.Title + `"})`)
		}
		fmt.Printf("  2. Or preview standalone (live reload + Git diff):\n       callora serve --watch --file %s\n", specOutPath)
	case scanner.FrameworkSpring:
		if bundledUI {
			serverURL := "http://localhost:8080"
			if len(res.Spec.Servers) > 0 && res.Spec.Servers[0].URL != "" {
				serverURL = strings.TrimRight(res.Spec.Servers[0].URL, "/")
			}
			fmt.Println("  1. Start your Spring Boot app and open:")
			fmt.Printf("       %s/callora/index.html\n", serverURL)
		}
		fmt.Printf("  2. Or preview standalone (live reload + Git diff):\n       callora serve --watch --file %s\n", specOutPath)
	case scanner.FrameworkNode:
		if bundledUI {
			fmt.Println("  1. Serve the static folder in NestJS (src/main.ts) or Express:")
			fmt.Println(`       // NestJS (NestExpressApplication):`)
			fmt.Println(`       const calloraDir = path.join(process.cwd(), 'public', 'callora');`)
			fmt.Println(`       if (fs.existsSync(calloraDir)) { app.useStaticAssets(calloraDir, { prefix: '/callora' }); }`)
			fmt.Println(`       // Express:`)
			fmt.Println(`       app.use('/callora', express.static('public/callora'))`)
		}
		fmt.Printf("  2. Or preview standalone (live reload + Git diff):\n       callora serve --watch --file %s\n", specOutPath)
	case scanner.FrameworkPython:
		if bundledUI {
			fmt.Println("  1. Mount the static folder in FastAPI/Flask:")
			fmt.Println(`       app.mount("/callora", StaticFiles(directory="static/callora", html=True), name="callora")`)
		}
		fmt.Printf("  2. Or preview standalone (live reload + Git diff):\n       callora serve --watch --file %s\n", specOutPath)
	default:
		fmt.Printf("  Preview standalone:\n       callora serve --watch --file %s\n", specOutPath)
	}
}
