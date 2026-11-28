package scanner

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/rajarathinam-MurugesaPandiyan/callora/internal/spec"
)

const (
	FrameworkAuto    = "auto"
	FrameworkGo      = "go"
	FrameworkSpring  = "spring"
	FrameworkNode    = "node"
	FrameworkPython  = "python"
	FrameworkOpenAPI = "openapi"
)

// ScanOptions configures a codebase scan for Callora spec generation.
type ScanOptions struct {
	RootDir   string
	Framework string
	Title     string
	Version   string
	BaseURL   string
}

// ScanResult holds the generated OpenAPI specification and metadata about the detected stack.
type ScanResult struct {
	Spec              *spec.OpenAPISpec
	RawJSON           []byte
	DetectedFramework string
	SubFramework      string
	FilesScanned      int
	EndpointCount     int
	SchemaCount       int
	StaticUIDir       string
	DefaultSpecPath   string
}

var pathBraceRe = regexp.MustCompile(`\{([a-zA-Z0-9_]+)\}`)

// Scan detects or uses the requested framework analyzer to build an OpenAPI 3.0.3 spec.
func Scan(opts ScanOptions) (*ScanResult, error) {
	if opts.RootDir == "" {
		opts.RootDir = "."
	}
	fw := strings.ToLower(strings.TrimSpace(opts.Framework))
	if fw == "" || fw == FrameworkAuto {
		detected, sub := DetectFramework(opts.RootDir)
		fw = detected
		if fw == "" {
			return nil, fmt.Errorf("could not auto-detect backend framework in %s (use --framework go|spring|node|python|openapi)", opts.RootDir)
		}
		_ = sub
	}

	var res *ScanResult
	var err error

	switch fw {
	case FrameworkGo, "gin", "echo", "fiber", "chi":
		res, err = scanGo(opts)
	case FrameworkSpring, "java", "springboot", "spring-boot", "kotlin":
		res, err = scanJavaSpring(opts)
	case FrameworkNode, "express", "nestjs", "fastify", "js", "ts", "javascript", "typescript":
		res, err = scanNode(opts)
	case FrameworkPython, "fastapi", "flask", "py":
		res, err = scanPython(opts)
	case FrameworkOpenAPI, "swagger":
		res, err = scanExistingOpenAPI(opts)
	default:
		return nil, fmt.Errorf("unsupported framework %q (supported: auto, go, spring, node, python, openapi)", opts.Framework)
	}

	if err != nil {
		return nil, err
	}

	// Count endpoints and schemas
	epCount := 0
	for _, methods := range res.Spec.Paths {
		epCount += len(methods)
	}
	res.EndpointCount = epCount
	if res.Spec.Components != nil {
		res.SchemaCount = len(res.Spec.Components.Schemas)
	}

	// Apply explicit user overrides if supplied
	if opts.Title != "" {
		res.Spec.Info.Title = opts.Title
	}
	if opts.Version != "" {
		res.Spec.Info.Version = opts.Version
	}
	if opts.BaseURL != "" {
		res.Spec.Servers = []spec.Server{{URL: opts.BaseURL, Description: "Configured server"}}
	}

	return res, nil
}

// DetectFramework inspects project marker files and returns (framework, subFramework).
func DetectFramework(rootDir string) (string, string) {
	// 1. Go
	if data, err := os.ReadFile(filepath.Join(rootDir, "go.mod")); err == nil {
		content := string(data)
		switch {
		case strings.Contains(content, "github.com/gin-gonic/gin"):
			return FrameworkGo, "Gin"
		case strings.Contains(content, "github.com/labstack/echo"):
			return FrameworkGo, "Echo"
		case strings.Contains(content, "github.com/gofiber/fiber"):
			return FrameworkGo, "Fiber"
		case strings.Contains(content, "github.com/go-chi/chi"):
			return FrameworkGo, "Chi"
		default:
			return FrameworkGo, "net/http"
		}
	}

	// 2. Java / Kotlin Spring Boot
	for _, marker := range []string{"pom.xml", "build.gradle", "build.gradle.kts"} {
		if data, err := os.ReadFile(filepath.Join(rootDir, marker)); err == nil {
			if strings.Contains(strings.ToLower(string(data)), "spring") {
				return FrameworkSpring, "Spring Boot"
			}
		}
	}

	// 3. Node.js / TypeScript
	if data, err := os.ReadFile(filepath.Join(rootDir, "package.json")); err == nil {
		var pkg struct {
			Dependencies    map[string]string `json:"dependencies"`
			DevDependencies map[string]string `json:"devDependencies"`
		}
		if json.Unmarshal(data, &pkg) == nil {
			if _, ok := pkg.Dependencies["@nestjs/core"]; ok {
				return FrameworkNode, "NestJS"
			}
			if _, ok := pkg.Dependencies["fastify"]; ok {
				return FrameworkNode, "Fastify"
			}
			if _, ok := pkg.Dependencies["express"]; ok {
				return FrameworkNode, "Express"
			}
		}
		return FrameworkNode, "Node.js"
	}

	// 4. Python (FastAPI / Flask)
	for _, marker := range []string{"pyproject.toml", "requirements.txt", "Pipfile"} {
		if data, err := os.ReadFile(filepath.Join(rootDir, marker)); err == nil {
			lower := strings.ToLower(string(data))
			if strings.Contains(lower, "fastapi") {
				return FrameworkPython, "FastAPI"
			}
			if strings.Contains(lower, "flask") {
				return FrameworkPython, "Flask"
			}
		}
	}

	// 5. Fallback scan by file extensions
	var hasGo, hasJava, hasJS, hasPy bool
	_ = walkSourceFiles(rootDir, func(path string, d fs.DirEntry) error {
		switch filepath.Ext(path) {
		case ".go":
			hasGo = true
		case ".java", ".kt":
			hasJava = true
		case ".ts", ".js", ".mjs":
			hasJS = true
		case ".py":
			hasPy = true
		}
		return nil
	})
	switch {
	case hasGo:
		return FrameworkGo, "Go"
	case hasJava:
		return FrameworkSpring, "Spring Boot"
	case hasPy:
		return FrameworkPython, "Python"
	case hasJS:
		return FrameworkNode, "Node.js"
	}

	// 6. Existing OpenAPI/Swagger spec
	for _, candidate := range existingSpecCandidates() {
		if _, err := os.Stat(filepath.Join(rootDir, candidate)); err == nil {
			return FrameworkOpenAPI, "OpenAPI"
		}
	}

	return "", ""
}

func walkSourceFiles(rootDir string, fn func(path string, d fs.DirEntry) error) error {
	return filepath.WalkDir(rootDir, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			name := d.Name()
			if name == ".git" || name == "node_modules" || name == "vendor" ||
				name == "target" || name == "build" || name == "dist" ||
				name == ".venv" || name == "venv" || name == "__pycache__" ||
				name == ".idea" || name == ".gradle" {
				return filepath.SkipDir
			}
			return nil
		}
		return fn(path, d)
	})
}

func ensurePathParams(op *spec.Operation, normPath string) {
	matches := pathBraceRe.FindAllStringSubmatch(normPath, -1)
	for _, m := range matches {
		if len(m) < 2 {
			continue
		}
		name := m[1]
		found := false
		for _, p := range op.Parameters {
			if p.In == "path" && p.Name == name {
				found = true
				break
			}
		}
		if !found {
			op.Parameters = append(op.Parameters, spec.Parameter{
				Name:     name,
				In:       "path",
				Required: true,
				Schema:   &spec.Schema{Type: "string"},
			})
		}
	}
}

func upsertParam(op *spec.Operation, param spec.Parameter) {
	for i, existing := range op.Parameters {
		if existing.In == param.In && existing.Name == param.Name {
			if param.Description != "" {
				op.Parameters[i].Description = param.Description
			}
			if param.Required {
				op.Parameters[i].Required = true
			}
			if param.Schema != nil {
				op.Parameters[i].Schema = param.Schema
			}
			return
		}
	}
	op.Parameters = append(op.Parameters, param)
}

func cleanTagFromName(name string) string {
	for _, suffix := range []string{"RestController", "Controller", "Handler", "Router", "Routes", "Resource", "Service"} {
		if strings.HasSuffix(name, suffix) && len(name) > len(suffix) {
			name = strings.TrimSuffix(name, suffix)
			break
		}
	}
	if name == "" {
		return "General"
	}
	return name
}

func humanizeFuncName(name string) string {
	if name == "" {
		return ""
	}
	// Split camelCase / PascalCase / snake_case into readable summary
	name = strings.ReplaceAll(name, "_", " ")
	var out strings.Builder
	runes := []rune(name)
	for i, r := range runes {
		if i > 0 && r >= 'A' && r <= 'Z' {
			prev := runes[i-1]
			if (prev >= 'a' && prev <= 'z') || (i+1 < len(runes) && runes[i+1] >= 'a' && runes[i+1] <= 'z' && prev >= 'A' && prev <= 'Z') {
				out.WriteRune(' ')
			}
		}
		out.WriteRune(r)
	}
	return strings.TrimSpace(out.String())
}

// extractBalancedParens extracts the substring inside matching '(' and ')' starting at openIdx.
func extractBalancedParens(s string, openIdx int) (string, int, bool) {
	if openIdx < 0 || openIdx >= len(s) || s[openIdx] != '(' {
		return "", -1, false
	}
	depth := 1
	var quote byte
	for i := openIdx + 1; i < len(s); i++ {
		ch := s[i]
		if quote != 0 {
			if ch == quote && s[i-1] != '\\' {
				quote = 0
			}
			continue
		}
		if ch == '"' || ch == '\'' || ch == '`' {
			quote = ch
			continue
		}
		switch ch {
		case '(':
			depth++
		case ')':
			depth--
			if depth == 0 {
				return s[openIdx+1 : i], i, true
			}
		}
	}
	return "", -1, false
}
