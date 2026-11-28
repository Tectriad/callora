package scanner_test

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/rajarathinam-MurugesaPandiyan/callora/internal/scanner"
)

func writeFixture(t *testing.T, root, rel, content string) {
	t.Helper()
	full := filepath.Join(root, rel)
	if err := os.MkdirAll(filepath.Dir(full), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(full, []byte(content), 0644); err != nil {
		t.Fatal(err)
	}
}

func TestScanGoGin(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, "go.mod", "module example.com/ordersvc\n\ngo 1.25.0\n\nrequire github.com/gin-gonic/gin v1.11.0\n")
	writeFixture(t, dir, "models/order.go", `package models

type CreateOrderReq struct {
	CustomerEmail string `+"`json:\"customer_email\" binding:\"required\"`"+`
	Amount        int    `+"`json:\"amount\" binding:\"required\"`"+`
}
`)
	writeFixture(t, dir, "routes/routes.go", `package routes

import (
	"example.com/ordersvc/models"
	"github.com/gin-gonic/gin"
)

func Register(r *gin.Engine) {
	r.GET("/health", HealthCheck)
	v1 := r.Group("/api/v1")
	v1.Use(JWTAuthMiddleware())
	{
		orders := v1.Group("/orders")
		orders.POST("", CreateOrder)
		orders.GET("/:id", GetOrder)
	}
}

func HealthCheck(c *gin.Context) {}

// @Summary Create a new order
// @Tags Orders
func CreateOrder(c *gin.Context) {
	var req models.CreateOrderReq
	_ = c.ShouldBindJSON(&req)
}

func GetOrder(c *gin.Context) {
	_ = c.Param("id")
	_ = c.Query("expand")
}
`)

	res, err := scanner.Scan(scanner.ScanOptions{RootDir: dir, Framework: "auto"})
	if err != nil {
		t.Fatalf("scan Go Gin failed: %v", err)
	}
	if res.DetectedFramework != scanner.FrameworkGo || res.SubFramework != "Gin" {
		t.Fatalf("expected go/Gin, got %s/%s", res.DetectedFramework, res.SubFramework)
	}
	if res.EndpointCount != 3 {
		t.Fatalf("expected 3 endpoints, got %d", res.EndpointCount)
	}
	if res.Spec.Paths["/api/v1/orders/{id}"]["get"] == nil {
		t.Fatalf("expected GET /api/v1/orders/{id} in spec")
	}
	getOp := res.Spec.Paths["/api/v1/orders/{id}"]["get"]
	if len(getOp.Security) == 0 {
		t.Errorf("expected JWTAuthMiddleware group endpoint to include BearerAuth security")
	}
	postOp := res.Spec.Paths["/api/v1/orders"]["post"]
	if postOp == nil || postOp.RequestBody == nil {
		t.Fatalf("expected POST /api/v1/orders with RequestBody schema")
	}
	if res.SchemaCount == 0 {
		t.Errorf("expected at least 1 schema from models.CreateOrderReq")
	}
}

func TestScanJavaSpringBoot(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, "pom.xml", `<project><dependencies><dependency><artifactId>spring-boot-starter-web</artifactId></dependency></dependencies></project>`)
	writeFixture(t, dir, "src/main/resources/application.properties", "spring.application.name=user-service\nserver.port=9090\n")
	writeFixture(t, dir, "src/main/java/com/acme/dto/CreateUserRequest.java", `package com.acme.dto;
import jakarta.validation.constraints.NotBlank;

public class CreateUserRequest {
    @NotBlank
    private String email;
    private String fullName;
    private int age;
}
`)
	writeFixture(t, dir, "src/main/java/com/acme/controller/UserController.java", `package com.acme.controller;

import com.acme.dto.CreateUserRequest;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/users")
public class UserController {

    @GetMapping("/{id}")
    public Object getUser(@PathVariable String id, @RequestParam(required = false, defaultValue = "false") boolean verbose) {
        return null;
    }

    @PostMapping
    public Object createUser(@RequestBody CreateUserRequest body) {
        return null;
    }
}
`)

	res, err := scanner.Scan(scanner.ScanOptions{RootDir: dir, Framework: "auto"})
	if err != nil {
		t.Fatalf("scan Spring Boot failed: %v", err)
	}
	if res.DetectedFramework != scanner.FrameworkSpring {
		t.Fatalf("expected spring framework, got %s", res.DetectedFramework)
	}
	if res.EndpointCount != 2 {
		t.Fatalf("expected 2 endpoints, got %d", res.EndpointCount)
	}
	if len(res.Spec.Servers) == 0 || res.Spec.Servers[0].URL != "http://localhost:9090" {
		t.Errorf("expected server URL http://localhost:9090 from application.properties, got %+v", res.Spec.Servers)
	}
	postOp := res.Spec.Paths["/api/users"]["post"]
	if postOp == nil || postOp.RequestBody == nil {
		t.Fatalf("expected POST /api/users with RequestBody")
	}
	if res.Spec.Components.Schemas["CreateUserRequest"] == nil {
		t.Errorf("expected CreateUserRequest schema in components.schemas")
	}
}

func TestScanNodeNestJSAndExpress(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, "package.json", `{"name":"catalog-api","version":"2.1.0","dependencies":{"@nestjs/core":"^10.0.0"}}`)
	writeFixture(t, dir, "src/product.dto.ts", `export class CreateProductDto {
  title: string;
  price: number;
  inStock?: boolean;
}`)
	writeFixture(t, dir, "src/product.controller.ts", `
@ApiTags('Products')
@Controller('products')
export class ProductController {
  @Get(':id')
  findOne(@Param('id') id: string, @Query('currency') currency: string) {}

  @Post()
  create(@Body() dto: CreateProductDto) {}
}
`)

	res, err := scanner.Scan(scanner.ScanOptions{RootDir: dir, Framework: "auto"})
	if err != nil {
		t.Fatalf("scan Node/NestJS failed: %v", err)
	}
	if res.DetectedFramework != scanner.FrameworkNode || res.SubFramework != "NestJS" {
		t.Fatalf("expected node/NestJS, got %s/%s", res.DetectedFramework, res.SubFramework)
	}
	if res.Spec.Paths["/products/{id}"]["get"] == nil {
		t.Fatalf("expected GET /products/{id}")
	}
	if res.Spec.Paths["/products"]["post"] == nil || res.Spec.Paths["/products"]["post"].RequestBody == nil {
		t.Fatalf("expected POST /products with RequestBody")
	}
	if res.Spec.Components.Schemas["CreateProductDto"] == nil {
		t.Errorf("expected CreateProductDto schema")
	}
}

func TestScanPythonFastAPI(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, "requirements.txt", "fastapi==0.115.0\nuvicorn\n")
	writeFixture(t, dir, "main.py", `from fastapi import FastAPI, APIRouter
from pydantic import BaseModel

app = FastAPI()
router = APIRouter(prefix="/items", tags=["Items"])

class ItemCreate(BaseModel):
    name: str
    price: float
    active: bool = True

@router.get("/{item_id}")
async def read_item(item_id: int, q: str = None):
    """Fetch a single item by ID."""
    return {}

@router.post("/")
async def create_item(payload: ItemCreate):
    return {}

app.include_router(router, prefix="/api/v1")
`)

	res, err := scanner.Scan(scanner.ScanOptions{RootDir: dir, Framework: "auto"})
	if err != nil {
		t.Fatalf("scan Python FastAPI failed: %v", err)
	}
	if res.DetectedFramework != scanner.FrameworkPython || res.SubFramework != "FastAPI" {
		t.Fatalf("expected python/FastAPI, got %s/%s", res.DetectedFramework, res.SubFramework)
	}
	if res.Spec.Paths["/api/v1/items/{item_id}"]["get"] == nil {
		t.Fatalf("expected GET /api/v1/items/{item_id}, got paths: %+v", res.Spec.Paths)
	}
	if res.Spec.Paths["/api/v1/items"]["post"] == nil || res.Spec.Paths["/api/v1/items"]["post"].RequestBody == nil {
		t.Fatalf("expected POST /api/v1/items with RequestBody")
	}
	if res.Spec.Components.Schemas["ItemCreate"] == nil {
		t.Errorf("expected ItemCreate Pydantic schema")
	}
}

func TestScanGoGinControllerVsServiceSameMethodName(t *testing.T) {
	dir := t.TempDir()
	writeFixture(t, dir, "go.mod", "module example.com/app\n\ngo 1.25.0\n\nrequire github.com/gin-gonic/gin v1.11.0\n")
	writeFixture(t, dir, "models/owner.go", `package models

type SendOTPRequest struct {
	Email string `+"`json:\"email\" binding:\"required,email\"`"+`
}
`)
	writeFixture(t, dir, "controller/owner/impl.go", `package owner

import (
	"example.com/app/models"
	"github.com/gin-gonic/gin"
)

type OwnerImpl struct{}

// SendOTP godoc
// @Summary Send email OTP
// @Tags Owner
// @Param request body models.SendOTPRequest true "Owner Email"
func (h *OwnerImpl) SendOTP(c *gin.Context) {
	var req models.SendOTPRequest
	_ = c.ShouldBindJSON(&req)
}
`)
	// Alphabetically after controller/ — must NOT overwrite HTTP handler SendOTP
	writeFixture(t, dir, "service/owner/impl.go", `package owner

import "context"

type OwnerService struct{}

func (s *OwnerService) SendOTP(ctx context.Context, email string) error {
	return nil
}
`)
	writeFixture(t, dir, "routes/routes.go", `package routes

import "github.com/gin-gonic/gin"

type Controller struct {
	OwnerController interface{ SendOTP(*gin.Context) }
}

func Register(r *gin.Engine, h *Controller) {
	r.POST("/public/owner/send-otp", h.OwnerController.SendOTP)
}
`)

	res, err := scanner.Scan(scanner.ScanOptions{RootDir: dir, Framework: "auto"})
	if err != nil {
		t.Fatalf("scan failed: %v", err)
	}
	op := res.Spec.Paths["/public/owner/send-otp"]["post"]
	if op == nil {
		t.Fatalf("expected POST /public/owner/send-otp")
	}
	if op.Summary != "Send email OTP" {
		t.Errorf("expected summary 'Send email OTP', got %q", op.Summary)
	}
	if op.RequestBody == nil || op.RequestBody.Content["application/json"].Schema == nil {
		t.Fatalf("expected RequestBody with JSON schema, got nil")
	}
	if res.Spec.Components.Schemas["models.SendOTPRequest"] == nil {
		t.Errorf("expected models.SendOTPRequest schema in components.schemas")
	}
}
