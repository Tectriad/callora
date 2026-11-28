package spec

import (
	"encoding/json"
	"regexp"
	"strings"
)

// OpenAPISpec represents an OpenAPI 3.0.3 specification serialized to callora.json.
type OpenAPISpec struct {
	OpenAPI    string                          `json:"openapi" yaml:"openapi"`
	Info       Info                            `json:"info" yaml:"info"`
	Servers    []Server                        `json:"servers,omitempty" yaml:"servers,omitempty"`
	Tags       []Tag                           `json:"tags,omitempty" yaml:"tags,omitempty"`
	Paths      map[string]map[string]*Operation `json:"paths" yaml:"paths"`
	Components *Components                     `json:"components,omitempty" yaml:"components,omitempty"`
	Security   []map[string][]string           `json:"security,omitempty" yaml:"security,omitempty"`
}

// Info holds API metadata.
type Info struct {
	Title       string `json:"title" yaml:"title"`
	Description string `json:"description,omitempty" yaml:"description,omitempty"`
	Version     string `json:"version" yaml:"version"`
}

// Server defines a target server URL.
type Server struct {
	URL         string `json:"url" yaml:"url"`
	Description string `json:"description,omitempty" yaml:"description,omitempty"`
}

// Tag groups endpoints in the sidebar.
type Tag struct {
	Name        string `json:"name" yaml:"name"`
	Description string `json:"description,omitempty" yaml:"description,omitempty"`
}

// Operation describes a single HTTP method on a path.
type Operation struct {
	Tags        []string              `json:"tags,omitempty" yaml:"tags,omitempty"`
	Summary     string                `json:"summary,omitempty" yaml:"summary,omitempty"`
	Description string                `json:"description,omitempty" yaml:"description,omitempty"`
	OperationID string                `json:"operationId,omitempty" yaml:"operationId,omitempty"`
	Parameters  []Parameter           `json:"parameters,omitempty" yaml:"parameters,omitempty"`
	RequestBody *RequestBody          `json:"requestBody,omitempty" yaml:"requestBody,omitempty"`
	Responses   map[string]Response   `json:"responses" yaml:"responses"`
	Security    []map[string][]string `json:"security,omitempty" yaml:"security,omitempty"`
}

// Parameter describes a path, query, or header parameter.
type Parameter struct {
	Name        string  `json:"name" yaml:"name"`
	In          string  `json:"in" yaml:"in"`
	Description string  `json:"description,omitempty" yaml:"description,omitempty"`
	Required    bool    `json:"required,omitempty" yaml:"required,omitempty"`
	Schema      *Schema `json:"schema,omitempty" yaml:"schema,omitempty"`
	Example     any     `json:"example,omitempty" yaml:"example,omitempty"`
}

// RequestBody describes an HTTP request payload.
type RequestBody struct {
	Description string               `json:"description,omitempty" yaml:"description,omitempty"`
	Required    bool                 `json:"required,omitempty" yaml:"required,omitempty"`
	Content     map[string]MediaType `json:"content" yaml:"content"`
}

// MediaType describes a content media type schema.
type MediaType struct {
	Schema *Schema `json:"schema,omitempty" yaml:"schema,omitempty"`
}

// Response describes an HTTP response.
type Response struct {
	Description string               `json:"description" yaml:"description"`
	Content     map[string]MediaType `json:"content,omitempty" yaml:"content,omitempty"`
}

// Components holds reusable schemas and security schemes.
type Components struct {
	Schemas         map[string]*Schema         `json:"schemas,omitempty" yaml:"schemas,omitempty"`
	SecuritySchemes map[string]*SecurityScheme `json:"securitySchemes,omitempty" yaml:"securitySchemes,omitempty"`
}

// SecurityScheme defines authentication methods such as Bearer JWT.
type SecurityScheme struct {
	Type         string `json:"type" yaml:"type"`
	Scheme       string `json:"scheme,omitempty" yaml:"scheme,omitempty"`
	BearerFormat string `json:"bearerFormat,omitempty" yaml:"bearerFormat,omitempty"`
	In           string `json:"in,omitempty" yaml:"in,omitempty"`
	Name         string `json:"name,omitempty" yaml:"name,omitempty"`
}

// Schema represents an OpenAPI JSON Schema object.
type Schema struct {
	Ref         string             `json:"$ref,omitempty" yaml:"$ref,omitempty"`
	Type        string             `json:"type,omitempty" yaml:"type,omitempty"`
	Format      string             `json:"format,omitempty" yaml:"format,omitempty"`
	Description string             `json:"description,omitempty" yaml:"description,omitempty"`
	Properties  map[string]*Schema `json:"properties,omitempty" yaml:"properties,omitempty"`
	Required    []string           `json:"required,omitempty" yaml:"required,omitempty"`
	Items       *Schema            `json:"items,omitempty" yaml:"items,omitempty"`
	Enum        []any              `json:"enum,omitempty" yaml:"enum,omitempty"`
	Default     any                `json:"default,omitempty" yaml:"default,omitempty"`
	Example     any                `json:"example,omitempty" yaml:"example,omitempty"`
	AllOf       []*Schema          `json:"allOf,omitempty" yaml:"allOf,omitempty"`
}

var (
	colonParamRe = regexp.MustCompile(`:([a-zA-Z0-9_]+)`)
	flaskParamRe = regexp.MustCompile(`<(?:[a-zA-Z_]+:)?([a-zA-Z0-9_]+)>`)
	multiSlashRe = regexp.MustCompile(`/+`)
)

// NewSpec creates a new OpenAPI 3.0.3 spec with sensible defaults.
func NewSpec(title, version, description, serverURL string) *OpenAPISpec {
	if title == "" {
		title = "API Documentation"
	}
	if version == "" {
		version = "1.0.0"
	}
	s := &OpenAPISpec{
		OpenAPI: "3.0.3",
		Info: Info{
			Title:       title,
			Description: description,
			Version:     version,
		},
		Paths: make(map[string]map[string]*Operation),
		Components: &Components{
			Schemas: make(map[string]*Schema),
			SecuritySchemes: map[string]*SecurityScheme{
				"BearerAuth": {
					Type:         "http",
					Scheme:       "bearer",
					BearerFormat: "JWT",
				},
			},
		},
	}
	if serverURL != "" {
		s.Servers = []Server{{URL: serverURL, Description: "Local server"}}
	}
	return s
}

// NormalizePath cleans slashes and converts :param or <type:param> syntax to {param}.
func NormalizePath(p string) string {
	p = strings.TrimSpace(p)
	if p == "" {
		return "/"
	}
	if !strings.HasPrefix(p, "/") {
		p = "/" + p
	}
	p = multiSlashRe.ReplaceAllString(p, "/")
	if len(p) > 1 {
		p = strings.TrimRight(p, "/")
	}
	p = colonParamRe.ReplaceAllString(p, `{$1}`)
	p = flaskParamRe.ReplaceAllString(p, `{$1}`)
	return p
}

// JoinPaths joins a base prefix and sub-route cleanly.
func JoinPaths(parts ...string) string {
	var nonEmpty []string
	for _, part := range parts {
		trimmed := strings.Trim(strings.TrimSpace(part), "/")
		if trimmed != "" {
			nonEmpty = append(nonEmpty, trimmed)
		}
	}
	if len(nonEmpty) == 0 {
		return "/"
	}
	return NormalizePath("/" + strings.Join(nonEmpty, "/"))
}

// AddOperation adds an HTTP operation to the spec, ensuring default responses and path params.
func (s *OpenAPISpec) AddOperation(rawPath, method string, op *Operation) {
	if s.Paths == nil {
		s.Paths = make(map[string]map[string]*Operation)
	}
	normPath := NormalizePath(rawPath)
	m := strings.ToLower(strings.TrimSpace(method))
	if m == "" {
		return
	}
	if _, ok := s.Paths[normPath]; !ok {
		s.Paths[normPath] = make(map[string]*Operation)
	}
	if len(op.Responses) == 0 {
		op.Responses = map[string]Response{
			"200": {Description: "Successful response"},
		}
	}
	s.Paths[normPath][m] = op
}

// EnsureSchema registers a schema under components.schemas.
func (s *OpenAPISpec) EnsureSchema(name string, schema *Schema) {
	if name == "" || schema == nil {
		return
	}
	if s.Components == nil {
		s.Components = &Components{}
	}
	if s.Components.Schemas == nil {
		s.Components.Schemas = make(map[string]*Schema)
	}
	s.Components.Schemas[name] = schema
}

// ToJSON serializes the spec into formatted JSON.
func (s *OpenAPISpec) ToJSON() ([]byte, error) {
	return json.MarshalIndent(s, "", "  ")
}
