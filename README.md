# Callora

**Callora** — a product of [Tectriad](https://github.com/Tectriad) — is a clean, Postman-style interactive API Studio and multi-framework OpenAPI CLI. It turns your backend routes into a unified `callora.json` specification rendered by a single common `index.html` interface — with environment variables, `{{token}}` interpolation, auto-generated mock JSON payloads, Bearer/Cookie auth support, request history, cURL export, and dark/light themes.

---

## Features

- **Split Common UI (`ui/`) with Offline Lucide Icons**: Cleanly separated [ui/index.html](ui/index.html), [ui/styles.css](ui/styles.css), [ui/app.js](ui/app.js), and bundled [ui/vendor/lucide.min.js](ui/vendor/lucide.min.js). Works seamlessly for both Swagger 2.0 and OpenAPI 3.0.x specs, either embedded in Go servers or served statically in Spring Boot, Express, NestJS, FastAPI, or Flask.
- **Multi-Framework CLI (`callora init`)**: Scans source code directly (zero external doc-generator dependency required) and generates `callora.json`:
  - **Go**: Gin, Echo, Fiber, Chi, `net/http`, plus `swaggo` comments and struct tags
  - **Java / Kotlin**: Spring Boot (`@RestController`, `@RequestMapping`, `@GetMapping`/`@PostMapping`/etc., `@PathVariable`, `@RequestParam`, `@RequestBody`, DTO classes, Java `record`s, enums, `application.properties`/`application.yml`)
  - **Node.js / TypeScript**: Express, Fastify, NestJS (`@Controller`, `@Get`/`@Post`, TypeScript interfaces & DTO classes)
  - **Python**: FastAPI & Flask (`APIRouter`, `Blueprint`, Pydantic `BaseModel` schemas)
  - **OpenAPI / Swagger Importer**: Existing `openapi.json`, `swagger.json`, `openapi.yaml`, `swagger.yaml`
- **Standalone Server (`callora serve`)**: Preview any local `callora.json` / `swagger.json` or live remote OpenAPI endpoint (`--url`).

---

## Installation

### Install via Homebrew (macOS / Linux / WSL — Recommended)
No Go toolchain required:
```bash
brew tap Tectriad/callora https://github.com/Tectriad/callora
brew install Tectriad/callora/callora
```
*(Or install from `main` anytime via `brew install --HEAD Tectriad/callora/callora`.)*

### Install on Linux (Prebuilt Binary)
*(Use `linux_arm64.tar.gz` on ARM64 machines.)*
```bash
mkdir -p ~/.local/bin
curl -fsSL https://github.com/Tectriad/callora/releases/download/v1.0.7/callora_v1.0.7_linux_amd64.tar.gz \
  | tar -xz -C ~/.local/bin callora
chmod +x ~/.local/bin/callora
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc
callora version
```

### Install on Windows (Git Bash)
*(Use `windows_arm64.zip` on Windows ARM64 machines.)*
```bash
mkdir -p ~/bin
curl -fLo ~/bin/callora.zip "https://github.com/Tectriad/callora/releases/download/v1.0.7/callora_v1.0.7_windows_amd64.zip"
powershell.exe -NoProfile -Command "Expand-Archive -Force '$HOME/bin/callora.zip' '$HOME/bin'"
rm ~/bin/callora.zip
echo 'export PATH="$HOME/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc
callora version
```

### Install on Windows (PowerShell)
```powershell
$binDir = "$env:LOCALAPPDATA\callora\bin"
New-Item -ItemType Directory -Force -Path $binDir | Out-Null
Invoke-WebRequest -Uri "https://github.com/Tectriad/callora/releases/download/v1.0.7/callora_v1.0.7_windows_amd64.zip" -OutFile "$env:TEMP\callora.zip"
Expand-Archive -Force "$env:TEMP\callora.zip" $binDir
Remove-Item "$env:TEMP\callora.zip"
[Environment]::SetEnvironmentVariable("Path", "$env:Path;$binDir", "User")
& "$binDir\callora.exe" version
```

### Install via Go (macOS / Linux / Windows Git Bash)
```bash
go install github.com/Tectriad/callora/cmd/callora@latest
export PATH="$PATH:$(go env GOPATH)/bin"
callora version
```

### Add as a Go Module Dependency
```bash
go get github.com/Tectriad/callora@latest
```

---

## Usage by Framework

### 1. Go (Gin / `net/http`)

1. Generate `docs/callora.json` and `docs/docs.go`:
   ```bash
   callora init
   ```
   `docs/docs.go` embeds `callora.json` via `//go:embed` and exposes `docs.ReadDoc`, `docs.CalloraInfo.ReadDoc`, and `docs.SwaggerInfo.ReadDoc` (drop-in compatibility for projects migrating from `swaggo`).
2. Register Callora in your Gin router:
   ```go
   import (
       "<your-module>/docs"
       "github.com/Tectriad/callora"
   )

   callora.Register(r, "/callora", callora.Config{
       Title:   "My Service | Callora",
       DocFunc: docs.ReadDoc,
       SpecURL: "/callora/callora.json",
   })
   ```
   Or with standard `net/http`:
   ```go
   http.Handle("/callora/", callora.HTTPHandler(callora.Config{
       Title:   "My Service | Callora",
       SpecURL: "/callora/callora.json",
   }))
   ```
3. Visit `http://localhost:8080/callora/`.

### 2. Java Spring Boot

Run inside your Spring Boot project root:
```bash
callora init --framework spring --ui
```
This scans your `@RestController` endpoints and DTOs/records and writes:
- `src/main/resources/static/callora/callora.json`
- `src/main/resources/static/callora/index.html`

Start your Spring Boot application and open:
`http://localhost:8080/callora/index.html`

*(Or serve live SpringDoc specs via `callora serve --url http://localhost:8080/v3/api-docs`.)*

### 3. Node.js (Express / NestJS / Fastify)

```bash
callora init --framework node --ui
```
Generates `public/callora/callora.json` and `public/callora/index.html`.

Serve in NestJS (`src/main.ts` with `NestExpressApplication`):
```ts
import * as fs from 'fs';
import * as path from 'path';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  const calloraDir = path.join(process.cwd(), 'public', 'callora');
  if (fs.existsSync(calloraDir)) {
    app.useStaticAssets(calloraDir, { prefix: '/callora' });
  }

  await app.listen(3000);
}
bootstrap();
```

Serve in Express:
```js
app.use('/callora', express.static('public/callora'));
```

### 4. Python (FastAPI / Flask)

```bash
callora init --framework python --ui
```
Generates `static/callora/callora.json` and `static/callora/index.html`.
Mount in FastAPI:
```python
from fastapi.staticfiles import StaticFiles
app.mount("/callora", StaticFiles(directory="static/callora", html=True), name="callora")
```

### 5. Standalone Preview (`callora serve`)

```bash
# Serve a generated callora.json or swagger.json
callora serve --file docs/callora.json --port 8085

# Serve a live OpenAPI endpoint
callora serve --url http://localhost:8080/v3/api-docs --port 8085
```

---

## Migrating from Swagger

Callora reads both **Swagger 2.0** (`definitions`, `in: "body"`) and **OpenAPI 3.0.x** specs natively, making migration incremental:

1. **Go (`swaggo/swag` + `gin-swagger`)**:
   Run `callora init` to generate `docs/callora.json` and `docs/docs.go` from your existing `swaggo` comments and structs. `docs/docs.go` exposes `docs.SwaggerInfo.ReadDoc` and `docs.ReadDoc` for drop-in compatibility:
   ```go
   // Replace: r.GET("/swagger/*any", ginSwagger.WrapHandler(swaggerFiles.Handler))
   callora.Register(r, "/callora", callora.Config{
       Title:   "My Service | Callora",
       DocFunc: docs.SwaggerInfo.ReadDoc, // or docs.ReadDoc
       SpecURL: "/callora/callora.json",
   })
   ```
   Then remove unused `gin-swagger` / `swaggo/files` imports with `go mod tidy`.

2. **Existing `swagger.json` / `swagger.yaml` / `openapi.json`**:
   Import your existing specification into Callora or preview it immediately:
   ```bash
   callora init --framework openapi
   # or preview directly without generating files:
   callora serve --file docs/swagger.json --port 8085
   ```

3. **SpringDoc / Express Swagger UI / FastAPI**:
   Preview any live Swagger/OpenAPI JSON endpoint with `callora serve --url http://localhost:8080/v3/api-docs --port 8085`, or run `callora init --framework <spring|node|python> --ui` to bundle the static Callora studio alongside your app.
