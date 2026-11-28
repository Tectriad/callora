package scanner

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"

	"github.com/rajarathinam-MurugesaPandiyan/callora/internal/spec"
	"gopkg.in/yaml.v3"
)

func existingSpecCandidates() []string {
	return []string{
		"callora.json",
		filepath.Join("docs", "callora.json"),
		"openapi.json",
		filepath.Join("docs", "openapi.json"),
		"swagger.json",
		filepath.Join("docs", "swagger.json"),
		"openapi.yaml",
		"openapi.yml",
		"swagger.yaml",
		filepath.Join("docs", "swagger.yaml"),
	}
}

func scanExistingOpenAPI(opts ScanOptions) (*ScanResult, error) {
	var foundPath string
	for _, candidate := range existingSpecCandidates() {
		p := filepath.Join(opts.RootDir, candidate)
		if _, err := os.Stat(p); err == nil {
			foundPath = p
			break
		}
	}
	if foundPath == "" {
		return nil, fmt.Errorf("no existing openapi.json, swagger.json, or openapi.yaml found in %s", opts.RootDir)
	}

	raw, err := os.ReadFile(foundPath)
	if err != nil {
		return nil, err
	}

	ext := filepath.Ext(foundPath)
	if ext == ".yaml" || ext == ".yml" {
		var parsed any
		if err := yaml.Unmarshal(raw, &parsed); err != nil {
			return nil, fmt.Errorf("failed to parse YAML spec %s: %w", foundPath, err)
		}
		raw, err = json.MarshalIndent(parsed, "", "  ")
		if err != nil {
			return nil, err
		}
	}

	var parsedSpec spec.OpenAPISpec
	if err := json.Unmarshal(raw, &parsedSpec); err != nil {
		return nil, fmt.Errorf("failed to parse OpenAPI JSON %s: %w", foundPath, err)
	}

	// Also count Swagger 2.0 definitions when Components is absent
	var rawMap map[string]any
	_ = json.Unmarshal(raw, &rawMap)
	schemaCount := 0
	if defs, ok := rawMap["definitions"].(map[string]any); ok {
		schemaCount = len(defs)
	}
	if parsedSpec.Components != nil && len(parsedSpec.Components.Schemas) > 0 {
		schemaCount = len(parsedSpec.Components.Schemas)
	}

	return &ScanResult{
		Spec:              &parsedSpec,
		RawJSON:           raw,
		DetectedFramework: FrameworkOpenAPI,
		SubFramework:      "OpenAPI",
		FilesScanned:      1,
		SchemaCount:       schemaCount,
		StaticUIDir:       "docs",
		DefaultSpecPath:   filepath.Join("docs", "callora.json"),
	}, nil
}
