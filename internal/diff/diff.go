package diff

import (
	"archive/tar"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"time"

	"github.com/Tectriad/callora/internal/spec"
)

// FieldChange describes a single property difference between old and new request body models.
type FieldChange struct {
	Path    string `json:"path"`
	Kind    string `json:"kind"` // "added", "removed", "changed"
	OldType string `json:"oldType,omitempty"`
	NewType string `json:"newType,omitempty"`
}

// EndpointModelDiff captures old vs new request body models for one endpoint.
type EndpointModelDiff struct {
	Method    string        `json:"method"`
	Path      string        `json:"path"`
	Schema    string        `json:"schema,omitempty"`
	OldSchema string        `json:"oldSchema,omitempty"`
	Status    string        `json:"status"` // "added", "modified", "removed"
	OldModel  any           `json:"oldModel,omitempty"`
	NewModel  any           `json:"newModel,omitempty"`
	Changes   []FieldChange `json:"changes,omitempty"`
}

// SpecDiff holds Git-backed request model diffs keyed by "METHOD /path".
type SpecDiff struct {
	BaseRef     string                       `json:"baseRef"`
	GeneratedAt string                       `json:"generatedAt"`
	Available   bool                         `json:"available"`
	Message     string                       `json:"message,omitempty"`
	Endpoints   map[string]EndpointModelDiff `json:"endpoints"`
}

// ToJSON serializes SpecDiff to formatted JSON.
func (d *SpecDiff) ToJSON() ([]byte, error) {
	if d.Endpoints == nil {
		d.Endpoints = map[string]EndpointModelDiff{}
	}
	return json.MarshalIndent(d, "", "  ")
}

// ComputeGitModelDiff extracts baseRef (default "HEAD") into a temporary directory,
// scans it via scanFn, and compares request body models against newSpec.
func ComputeGitModelDiff(projectDir, baseRef string, newSpec *spec.OpenAPISpec, scanFn func(dir string) (*spec.OpenAPISpec, error)) *SpecDiff {
	if strings.TrimSpace(baseRef) == "" {
		baseRef = "HEAD"
	}
	res := &SpecDiff{
		BaseRef:     baseRef,
		GeneratedAt: time.Now().UTC().Format(time.RFC3339),
		Endpoints:   make(map[string]EndpointModelDiff),
	}

	absDir, err := filepath.Abs(projectDir)
	if err != nil {
		res.Message = fmt.Sprintf("invalid project path: %v", err)
		return res
	}

	repoRoot, err := gitOutput(absDir, "rev-parse", "--show-toplevel")
	if err != nil {
		res.Message = "not a git repository"
		return res
	}
	if resolvedRoot, err := filepath.EvalSymlinks(repoRoot); err == nil {
		repoRoot = resolvedRoot
	}
	if resolvedAbs, err := filepath.EvalSymlinks(absDir); err == nil {
		absDir = resolvedAbs
	}

	if _, err := gitOutput(repoRoot, "rev-parse", "--verify", baseRef+"^{commit}"); err != nil {
		res.Message = fmt.Sprintf("git ref %q not found", baseRef)
		return res
	}

	relDir, err := filepath.Rel(repoRoot, absDir)
	if err != nil || strings.HasPrefix(relDir, "..") {
		relDir = "."
	}

	tmpDir, err := os.MkdirTemp("", "callora-git-diff-*")
	if err != nil {
		res.Message = fmt.Sprintf("failed to create temp snapshot dir: %v", err)
		return res
	}
	defer os.RemoveAll(tmpDir)

	if err := extractGitSnapshot(repoRoot, baseRef, tmpDir); err != nil {
		res.Message = fmt.Sprintf("failed to extract %s snapshot: %v", baseRef, err)
		return res
	}

	snapDir := tmpDir
	if relDir != "" && relDir != "." {
		snapDir = filepath.Join(tmpDir, relDir)
	}
	if _, err := os.Stat(snapDir); err != nil {
		diff := CompareSpecs(baseRef, spec.NewSpec("", "", "", ""), newSpec)
		diff.GeneratedAt = res.GeneratedAt
		return diff
	}

	oldSpec, err := scanFn(snapDir)
	if err != nil {
		oldSpec = spec.NewSpec("", "", "", "")
	}

	diff := CompareSpecs(baseRef, oldSpec, newSpec)
	diff.GeneratedAt = res.GeneratedAt
	return diff
}

// CompareSpecJSON parses two OpenAPI/Swagger JSON documents and compares their request body models.
func CompareSpecJSON(baseRef string, oldJSON, newJSON []byte) (*SpecDiff, error) {
	oldSpec, err := parseOpenAPIWithDefs(oldJSON)
	if err != nil {
		return nil, fmt.Errorf("parse old spec: %w", err)
	}
	newSpec, err := parseOpenAPIWithDefs(newJSON)
	if err != nil {
		return nil, fmt.Errorf("parse new spec: %w", err)
	}
	return CompareSpecs(baseRef, oldSpec, newSpec), nil
}

func parseOpenAPIWithDefs(raw []byte) (*spec.OpenAPISpec, error) {
	if len(bytes.TrimSpace(raw)) == 0 {
		return spec.NewSpec("", "", "", ""), nil
	}
	var parsed spec.OpenAPISpec
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return nil, err
	}
	// Support Swagger 2.0 "definitions" fallback into Components.Schemas.
	var rawMap struct {
		Definitions map[string]*spec.Schema `json:"definitions"`
	}
	if err := json.Unmarshal(raw, &rawMap); err == nil && len(rawMap.Definitions) > 0 {
		if parsed.Components == nil {
			parsed.Components = &spec.Components{Schemas: make(map[string]*spec.Schema)}
		} else if parsed.Components.Schemas == nil {
			parsed.Components.Schemas = make(map[string]*spec.Schema)
		}
		for k, v := range rawMap.Definitions {
			if _, exists := parsed.Components.Schemas[k]; !exists {
				parsed.Components.Schemas[k] = v
			}
		}
	}
	return &parsed, nil
}

// CompareSpecs diffs request body models across all endpoints in oldSpec and newSpec.
func CompareSpecs(baseRef string, oldSpec, newSpec *spec.OpenAPISpec) *SpecDiff {
	if strings.TrimSpace(baseRef) == "" {
		baseRef = "HEAD"
	}
	diff := &SpecDiff{
		BaseRef:     baseRef,
		GeneratedAt: time.Now().UTC().Format(time.RFC3339),
		Available:   true,
		Endpoints:   make(map[string]EndpointModelDiff),
	}

	oldBodies := extractSpecBodyEndpoints(oldSpec)
	newBodies := extractSpecBodyEndpoints(newSpec)

	allKeys := make(map[string]struct{}, len(oldBodies)+len(newBodies))
	for k := range oldBodies {
		allKeys[k] = struct{}{}
	}
	for k := range newBodies {
		allKeys[k] = struct{}{}
	}

	for key := range allKeys {
		oldInfo, hasOld := oldBodies[key]
		newInfo, hasNew := newBodies[key]

		switch {
		case !hasOld && hasNew:
			changes := diffShapeNodes("", nil, newInfo.shape)
			diff.Endpoints[key] = EndpointModelDiff{
				Method:   newInfo.method,
				Path:     newInfo.path,
				Schema:   newInfo.schemaName,
				Status:   "added",
				NewModel: newInfo.model,
				Changes:  changes,
			}
		case hasOld && !hasNew:
			changes := diffShapeNodes("", oldInfo.shape, nil)
			diff.Endpoints[key] = EndpointModelDiff{
				Method:    oldInfo.method,
				Path:      oldInfo.path,
				OldSchema: oldInfo.schemaName,
				Status:    "removed",
				OldModel:  oldInfo.model,
				Changes:   changes,
			}
		default:
			changes := diffShapeNodes("", oldInfo.shape, newInfo.shape)
			if len(changes) == 0 && reflect.DeepEqual(oldInfo.model, newInfo.model) {
				continue
			}
			diff.Endpoints[key] = EndpointModelDiff{
				Method:    newInfo.method,
				Path:      newInfo.path,
				Schema:    newInfo.schemaName,
				OldSchema: oldInfo.schemaName,
				Status:    "modified",
				OldModel:  oldInfo.model,
				NewModel:  newInfo.model,
				Changes:   changes,
			}
		}
	}

	return diff
}

type bodyEndpointInfo struct {
	method     string
	path       string
	schemaName string
	model      any
	shape      *shapeNode
}

type shapeNode struct {
	kind  string // "object", "array", "string", "integer", "number", "boolean", "any"
	props map[string]*shapeNode
	items *shapeNode
}

func extractSpecBodyEndpoints(s *spec.OpenAPISpec) map[string]bodyEndpointInfo {
	out := make(map[string]bodyEndpointInfo)
	if s == nil || s.Paths == nil {
		return out
	}

	for path, methods := range s.Paths {
		for method, op := range methods {
			if op == nil {
				continue
			}
			schema := extractOpBodySchema(op)
			if schema == nil {
				continue
			}
			upperMethod := strings.ToUpper(strings.TrimSpace(method))
			if upperMethod == "" {
				continue
			}
			key := upperMethod + " " + path
			visited := make(map[string]bool)
			out[key] = bodyEndpointInfo{
				method:     upperMethod,
				path:       path,
				schemaName: schemaName(schema),
				model:      resolveSchemaMock(s, schema, visited),
				shape:      resolveShapeNode(s, schema, make(map[string]bool)),
			}
		}
	}
	return out
}

func extractOpBodySchema(op *spec.Operation) *spec.Schema {
	if op == nil {
		return nil
	}
	if op.RequestBody != nil && len(op.RequestBody.Content) > 0 {
		if media, ok := op.RequestBody.Content["application/json"]; ok && media.Schema != nil {
			return media.Schema
		}
		keys := make([]string, 0, len(op.RequestBody.Content))
		for k := range op.RequestBody.Content {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys {
			if media := op.RequestBody.Content[k]; media.Schema != nil {
				return media.Schema
			}
		}
	}
	for i := range op.Parameters {
		p := op.Parameters[i]
		if p.In == "body" && p.Schema != nil {
			return p.Schema
		}
	}
	return nil
}

func schemaName(sc *spec.Schema) string {
	if sc == nil {
		return ""
	}
	if sc.Ref != "" {
		parts := strings.Split(sc.Ref, "/")
		return parts[len(parts)-1]
	}
	if sc.Type != "" {
		return sc.Type
	}
	return "inline"
}

func lookupRef(s *spec.OpenAPISpec, ref string) *spec.Schema {
	if s == nil || ref == "" || s.Components == nil || s.Components.Schemas == nil {
		return nil
	}
	for _, prefix := range []string{"#/components/schemas/", "#/definitions/"} {
		if strings.HasPrefix(ref, prefix) {
			return s.Components.Schemas[strings.TrimPrefix(ref, prefix)]
		}
	}
	return nil
}

func resolveShapeNode(s *spec.OpenAPISpec, sc *spec.Schema, visited map[string]bool) *shapeNode {
	if sc == nil {
		return &shapeNode{kind: "any"}
	}
	if sc.Ref != "" {
		if visited[sc.Ref] {
			return &shapeNode{kind: "object", props: map[string]*shapeNode{}}
		}
		next := copyVisited(visited)
		next[sc.Ref] = true
		if target := lookupRef(s, sc.Ref); target != nil {
			return resolveShapeNode(s, target, next)
		}
		return &shapeNode{kind: "object", props: map[string]*shapeNode{}}
	}
	if len(sc.AllOf) > 0 {
		merged := &shapeNode{kind: "object", props: make(map[string]*shapeNode)}
		for _, sub := range sc.AllOf {
			node := resolveShapeNode(s, sub, visited)
			for k, v := range node.props {
				merged.props[k] = v
			}
		}
		return merged
	}
	if sc.Type == "object" || len(sc.Properties) > 0 {
		props := make(map[string]*shapeNode, len(sc.Properties))
		for k, prop := range sc.Properties {
			props[k] = resolveShapeNode(s, prop, visited)
		}
		return &shapeNode{kind: "object", props: props}
	}
	if sc.Type == "array" {
		var items *shapeNode
		if sc.Items != nil {
			items = resolveShapeNode(s, sc.Items, visited)
		}
		return &shapeNode{kind: "array", items: items}
	}
	kind := sc.Type
	if kind == "" {
		kind = "any"
	}
	if sc.Format != "" {
		kind = kind + "(" + sc.Format + ")"
	}
	return &shapeNode{kind: kind}
}

func diffShapeNodes(prefix string, oldNode, newNode *shapeNode) []FieldChange {
	var changes []FieldChange

	switch {
	case oldNode == nil && newNode == nil:
		return nil
	case oldNode == nil && newNode != nil:
		if newNode.kind == "object" && len(newNode.props) > 0 {
			for _, k := range sortedKeys(newNode.props) {
				changes = append(changes, diffShapeNodes(joinFieldPath(prefix, k), nil, newNode.props[k])...)
			}
			return changes
		}
		if newNode.kind == "array" && newNode.items != nil && newNode.items.kind == "object" && len(newNode.items.props) > 0 {
			arrPrefix := prefix + "[]"
			if prefix == "" {
				arrPrefix = "[]"
			}
			for _, k := range sortedKeys(newNode.items.props) {
				changes = append(changes, diffShapeNodes(joinFieldPath(arrPrefix, k), nil, newNode.items.props[k])...)
			}
			return changes
		}
		if prefix != "" {
			changes = append(changes, FieldChange{Path: prefix, Kind: "added", NewType: describeShape(newNode)})
		}
		return changes
	case oldNode != nil && newNode == nil:
		if oldNode.kind == "object" && len(oldNode.props) > 0 {
			for _, k := range sortedKeys(oldNode.props) {
				changes = append(changes, diffShapeNodes(joinFieldPath(prefix, k), oldNode.props[k], nil)...)
			}
			return changes
		}
		if oldNode.kind == "array" && oldNode.items != nil && oldNode.items.kind == "object" && len(oldNode.items.props) > 0 {
			arrPrefix := prefix + "[]"
			if prefix == "" {
				arrPrefix = "[]"
			}
			for _, k := range sortedKeys(oldNode.items.props) {
				changes = append(changes, diffShapeNodes(joinFieldPath(arrPrefix, k), oldNode.items.props[k], nil)...)
			}
			return changes
		}
		if prefix != "" {
			changes = append(changes, FieldChange{Path: prefix, Kind: "removed", OldType: describeShape(oldNode)})
		}
		return changes
	}

	if oldNode.kind == "object" && newNode.kind == "object" {
		allProps := make(map[string]struct{}, len(oldNode.props)+len(newNode.props))
		for k := range oldNode.props {
			allProps[k] = struct{}{}
		}
		for k := range newNode.props {
			allProps[k] = struct{}{}
		}
		keys := make([]string, 0, len(allProps))
		for k := range allProps {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys {
			changes = append(changes, diffShapeNodes(joinFieldPath(prefix, k), oldNode.props[k], newNode.props[k])...)
		}
		return changes
	}

	if oldNode.kind == "array" && newNode.kind == "array" {
		arrPrefix := prefix + "[]"
		if prefix == "" {
			arrPrefix = "[]"
		}
		return diffShapeNodes(arrPrefix, oldNode.items, newNode.items)
	}

	if oldNode.kind != newNode.kind {
		path := prefix
		if path == "" {
			path = "(body)"
		}
		changes = append(changes, FieldChange{
			Path:    path,
			Kind:    "changed",
			OldType: describeShape(oldNode),
			NewType: describeShape(newNode),
		})
	}
	return changes
}

func describeShape(n *shapeNode) string {
	if n == nil {
		return "any"
	}
	if n.kind == "array" && n.items != nil {
		return "[]" + describeShape(n.items)
	}
	return n.kind
}

func joinFieldPath(prefix, key string) string {
	if prefix == "" {
		return key
	}
	return prefix + "." + key
}

func sortedKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

func resolveSchemaMock(s *spec.OpenAPISpec, sc *spec.Schema, visited map[string]bool) any {
	if sc == nil {
		return map[string]any{}
	}
	if sc.Example != nil {
		return sc.Example
	}
	if sc.Ref != "" {
		if visited[sc.Ref] {
			return map[string]any{}
		}
		next := copyVisited(visited)
		next[sc.Ref] = true
		if target := lookupRef(s, sc.Ref); target != nil {
			return resolveSchemaMock(s, target, next)
		}
		return map[string]any{}
	}
	if len(sc.AllOf) > 0 {
		merged := make(map[string]any)
		for _, sub := range sc.AllOf {
			if part, ok := resolveSchemaMock(s, sub, visited).(map[string]any); ok {
				for k, v := range part {
					merged[k] = v
				}
			}
		}
		return merged
	}
	if sc.Type == "object" || len(sc.Properties) > 0 {
		obj := make(map[string]any, len(sc.Properties))
		for _, propName := range sortedKeys(sc.Properties) {
			obj[propName] = resolvePropertyMock(s, propName, sc.Properties[propName], visited)
		}
		return obj
	}
	if sc.Type == "array" {
		if sc.Items != nil {
			return []any{resolveSchemaMock(s, sc.Items, visited)}
		}
		return []any{}
	}
	return resolvePropertyMock(s, "value", sc, visited)
}

func resolvePropertyMock(s *spec.OpenAPISpec, propName string, propDef *spec.Schema, visited map[string]bool) any {
	if propDef == nil {
		return ""
	}
	if propDef.Example != nil {
		return propDef.Example
	}
	if propDef.Default != nil {
		return propDef.Default
	}
	if len(propDef.Enum) > 0 {
		return propDef.Enum[0]
	}
	if propDef.Ref != "" || len(propDef.AllOf) > 0 || len(propDef.Properties) > 0 {
		return resolveSchemaMock(s, propDef, visited)
	}
	if propDef.Type == "array" {
		if propDef.Items != nil {
			return []any{resolveSchemaMock(s, propDef.Items, visited)}
		}
		return []any{}
	}
	if propDef.Type == "integer" || propDef.Type == "number" {
		if propDef.Format == "double" || propDef.Format == "float" || propDef.Type == "number" {
			return 10.5
		}
		return 1
	}
	if propDef.Type == "boolean" {
		return true
	}
	if propDef.Type == "object" {
		return map[string]any{}
	}

	lower := strings.ToLower(propName)
	switch {
	case propDef.Format == "email" || strings.Contains(lower, "email"):
		return "user@example.com"
	case propDef.Format == "uuid" || lower == "uuid":
		return "550e8400-e29b-41d4-a716-446655440000"
	case propDef.Format == "date-time":
		return "2026-01-01T00:00:00Z"
	case propDef.Format == "date":
		return "2026-01-01"
	case propDef.Format == "uri" || propDef.Format == "url" || strings.Contains(lower, "url"):
		return "https://example.com"
	case strings.Contains(lower, "phone"):
		return "+919876543210"
	case strings.Contains(lower, "otp"):
		return "123456"
	case lower == "_id" || lower == "id" || strings.HasSuffix(lower, "id"):
		return "6748a1b2c3d4e5f607182930"
	case strings.Contains(lower, "password"):
		return "Secret@123"
	case strings.Contains(lower, "city"):
		return "Chennai"
	case strings.Contains(lower, "state"):
		return "Tamil Nadu"
	case strings.Contains(lower, "country"):
		return "India"
	case strings.Contains(lower, "postal") || strings.Contains(lower, "zip"):
		return "600040"
	case strings.Contains(lower, "name"):
		return "Sample Name"
	case strings.Contains(lower, "status"):
		return "active"
	default:
		return "sample_" + propName
	}
}

func copyVisited(src map[string]bool) map[string]bool {
	dst := make(map[string]bool, len(src)+1)
	for k, v := range src {
		dst[k] = v
	}
	return dst
}

func gitOutput(dir string, args ...string) (string, error) {
	cmd := exec.Command("git", append([]string{"-C", dir}, args...)...)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		return "", fmt.Errorf("%v: %s", err, strings.TrimSpace(stderr.String()))
	}
	return strings.TrimSpace(stdout.String()), nil
}

func extractGitSnapshot(repoRoot, baseRef, destDir string) error {
	cmd := exec.Command("git", "-C", repoRoot, "archive", "--format=tar", baseRef)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Start(); err != nil {
		return err
	}

	extractErr := untarSafe(stdout, destDir)
	waitErr := cmd.Wait()
	if extractErr != nil {
		return extractErr
	}
	if waitErr != nil {
		return fmt.Errorf("git archive: %v (%s)", waitErr, strings.TrimSpace(stderr.String()))
	}
	return nil
}

func untarSafe(r io.Reader, destDir string) error {
	cleanDest := filepath.Clean(destDir)
	tr := tar.NewReader(r)
	for {
		hdr, err := tr.Next()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
		target := filepath.Join(cleanDest, filepath.FromSlash(hdr.Name))
		if !strings.HasPrefix(target, cleanDest+string(filepath.Separator)) && target != cleanDest {
			continue
		}
		switch hdr.Typeflag {
		case tar.TypeDir:
			if err := os.MkdirAll(target, 0755); err != nil {
				return err
			}
		case tar.TypeReg:
			if err := os.MkdirAll(filepath.Dir(target), 0755); err != nil {
				return err
			}
			f, err := os.OpenFile(target, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0644)
			if err != nil {
				return err
			}
			_, copyErr := io.Copy(f, tr)
			closeErr := f.Close()
			if copyErr != nil {
				return copyErr
			}
			if closeErr != nil {
				return closeErr
			}
		}
	}
}
