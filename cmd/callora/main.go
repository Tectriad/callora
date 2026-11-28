package main

import (
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/rajarathinam-MurugesaPandiyan/callora"
	"github.com/rajarathinam-MurugesaPandiyan/callora/internal/scanner"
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
  init      Analyze backend source code, generate callora.json, and optionally bundle index.html
  serve     Serve the common Callora UI standalone for any callora.json or OpenAPI URL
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
  callora init --framework spring --ui
  callora init --framework go --out docs/callora.json
  callora serve --file docs/callora.json --port 8085
  callora serve --url http://localhost:8080/v3/api-docs --port 8085`)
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
	theme := fs.String("theme", "dark", "Initial UI theme when bundling index.html (dark, light)")
	_ = fs.Parse(args)

	fmt.Printf("[callora] Scanning project at %s (framework: %s)...\n", *dir, *framework)

	res, err := scanner.Scan(scanner.ScanOptions{
		RootDir:   *dir,
		Framework: *framework,
		Title:     *title,
		Version:   *apiVersion,
		BaseURL:   *baseURL,
	})
	if err != nil {
		log.Fatalf("[error] %v", err)
	}

	shouldBundleUI := false
	switch strings.ToLower(strings.TrimSpace(*bundleUI)) {
	case "true", "1", "yes":
		shouldBundleUI = true
	case "false", "0", "no":
		shouldBundleUI = false
	default:
		// Auto-bundle static index.html for non-Go frameworks; Go apps embed via callora Go package.
		shouldBundleUI = res.DetectedFramework != scanner.FrameworkGo
	}

	specOutPath := *out
	if specOutPath == "" {
		if shouldBundleUI {
			specOutPath = filepath.Join(*dir, res.DefaultSpecPath)
		} else {
			specOutPath = filepath.Join(*dir, "docs", "callora.json")
		}
	}

	if err := os.MkdirAll(filepath.Dir(specOutPath), 0755); err != nil {
		log.Fatalf("[error] Failed to create output directory: %v", err)
	}

	var specBytes []byte
	if len(res.RawJSON) > 0 && *title == "" && *apiVersion == "" && *baseURL == "" {
		specBytes = res.RawJSON
	} else {
		specBytes, err = res.Spec.ToJSON()
		if err != nil {
			log.Fatalf("[error] Failed to serialize spec: %v", err)
		}
	}

	if err := os.WriteFile(specOutPath, specBytes, 0644); err != nil {
		log.Fatalf("[error] Failed to write %s: %v", specOutPath, err)
	}

	fmt.Printf("[ok] Detected %s (%s) — scanned %d files, found %d endpoints, %d schemas\n",
		res.SubFramework, res.DetectedFramework, res.FilesScanned, res.EndpointCount, res.SchemaCount)
	fmt.Printf("[ok] Generated %s\n", specOutPath)

	shouldWriteGoDocs := false
	switch strings.ToLower(strings.TrimSpace(*goDocs)) {
	case "true", "1", "yes":
		shouldWriteGoDocs = true
	case "false", "0", "no":
		shouldWriteGoDocs = false
	default:
		shouldWriteGoDocs = res.DetectedFramework == scanner.FrameworkGo
	}

	var docsGoPath string
	if shouldWriteGoDocs {
		docsGoPath, err = writeGoDocsFile(specOutPath)
		if err != nil {
			log.Fatalf("[error] Failed to generate docs.go: %v", err)
		}
		fmt.Printf("[ok] Generated %s\n", docsGoPath)
	}

	if shouldBundleUI {
		uiDir := filepath.Dir(specOutPath)
		uiPath := filepath.Join(uiDir, "index.html")
		uiTitle := res.Spec.Info.Title
		if uiTitle == "" {
			uiTitle = "Callora | API Studio"
		} else if !strings.Contains(strings.ToLower(uiTitle), "callora") {
			uiTitle = uiTitle + " | Callora"
		}
		htmlBytes, err := callora.RenderHTML(callora.Config{
			Title:    uiTitle,
			SpecURL:  "./" + filepath.Base(specOutPath),
			BasePath: "/",
			Theme:    *theme,
		})
		if err != nil {
			log.Fatalf("[error] Failed to render common index.html: %v", err)
		}
		if err := os.WriteFile(uiPath, htmlBytes, 0644); err != nil {
			log.Fatalf("[error] Failed to write %s: %v", uiPath, err)
		}
		fmt.Printf("[ok] Bundled common Callora UI at %s\n", uiPath)
	}

	printNextSteps(res, specOutPath, docsGoPath, shouldBundleUI)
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
	theme := fs.String("theme", "dark", "Initial UI theme (dark, light)")
	_ = fs.Parse(args)

	var handler http.Handler
	sourceLabel := ""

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
	} else {
		filePath := *file
		if filePath == "" {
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
					filePath = candidate
					break
				}
			}
		}
		if filePath == "" {
			log.Fatalf("[error] No spec file found. Run 'callora init' first or pass --file / --url.")
		}
		data, err := os.ReadFile(filePath)
		if err != nil {
			log.Fatalf("[error] Error reading spec file %s: %v", filePath, err)
		}
		sourceLabel = filePath
		handler = callora.HTTPHandler(callora.Config{
			Title:    *title,
			SpecData: data,
			BasePath: "/",
			Theme:    *theme,
		})
	}

	mux := http.NewServeMux()
	mux.Handle("/", handler)

	cleanPort := strings.TrimPrefix(*port, ":")
	addr := ":" + cleanPort
	fmt.Printf("\nCallora API Studio running at: http://localhost:%s/\n", cleanPort)
	fmt.Printf("Serving specification from   : %s\n", sourceLabel)
	fmt.Println("Press Ctrl+C to stop.")

	if err := http.ListenAndServe(addr, mux); err != nil {
		log.Fatalf("Server error: %v", err)
	}
}

func printNextSteps(res *scanner.ScanResult, specOutPath, docsGoPath string, bundledUI bool) {
	fmt.Println("\nNext steps:")
	switch res.DetectedFramework {
	case scanner.FrameworkGo:
		fmt.Println("  1. Import Callora (and your generated docs package) in your Go router:")
		fmt.Println(`       import "github.com/rajarathinam-MurugesaPandiyan/callora"`)
		if docsGoPath != "" {
			fmt.Println(`       // with "<your-module>/docs":`)
			fmt.Println(`       callora.Register(r, "/callora", callora.Config{Title: "` + res.Spec.Info.Title + `", DocFunc: docs.ReadDoc})`)
		} else {
			fmt.Println(`       callora.Register(r, "/callora", callora.Config{Title: "` + res.Spec.Info.Title + `"})`)
		}
		fmt.Printf("  2. Or preview standalone:\n       callora serve --file %s\n", specOutPath)
	case scanner.FrameworkSpring:
		if bundledUI {
			serverURL := "http://localhost:8080"
			if len(res.Spec.Servers) > 0 && res.Spec.Servers[0].URL != "" {
				serverURL = strings.TrimRight(res.Spec.Servers[0].URL, "/")
			}
			fmt.Println("  1. Start your Spring Boot app and open:")
			fmt.Printf("       %s/callora/index.html\n", serverURL)
		}
		fmt.Printf("  2. Or preview standalone:\n       callora serve --file %s\n", specOutPath)
	case scanner.FrameworkNode:
		if bundledUI {
			fmt.Println("  1. Serve the static folder in Express/NestJS:")
			fmt.Println(`       app.use('/callora', express.static('public/callora'))`)
		}
		fmt.Printf("  2. Or preview standalone:\n       callora serve --file %s\n", specOutPath)
	case scanner.FrameworkPython:
		if bundledUI {
			fmt.Println("  1. Mount the static folder in FastAPI/Flask:")
			fmt.Println(`       app.mount("/callora", StaticFiles(directory="static/callora", html=True), name="callora")`)
		}
		fmt.Printf("  2. Or preview standalone:\n       callora serve --file %s\n", specOutPath)
	default:
		fmt.Printf("  Preview standalone:\n       callora serve --file %s\n", specOutPath)
	}
}
