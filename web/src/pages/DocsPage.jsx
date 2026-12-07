import { useEffect, useMemo, useState } from 'react'
import { Info, Search } from 'lucide-react'
import CodeBlock from '../components/CodeBlock'

const DOC_SECTIONS = [
  { id: 'install', label: '1. Install CLI' },
  { id: 'how-it-works', label: '2. How It Works' },
  { id: 'frameworks', label: '3. Framework Guides' },
  { id: 'migrate-swagger', label: '4. Migrate from Swagger' },
  { id: 'cli-reference', label: '5. CLI Reference' },
  { id: 'release-notes', label: '6. Release Notes' },
]

const RELEASE_NOTES = [
  {
    version: 'v1.0.8',
    badge: 'New',
    isNew: true,
    title: 'Warm Paper Studio, Lottie Brand Mark & Collapsible Navigation',
    summary:
      'A complete visual and ergonomic refresh of Callora Studio and the documentation site, designed for calm, low-glare API testing.',
    items: [
      'Warm Paper / Tactile Editorial theme (#F3F1EC frame & sidebar, #FAF9F6 canvas, #FFFFFF elevated cards, #1C1B18 charcoal ink, #2F2E2B send button, and #D97757 terracotta accents) with a matching Warm Espresso dark mode and zero-FOUC theme sync.',
      'Animated Lottie brand mark (assets/logo.json + offline vendor/lottie_light.min.js) across the web app and embedded UI, with prefers-reduced-motion support and PNG fallback.',
      'Collapsible left sidebar toggle (#sidebarToggleBtn) with ⌘B / Ctrl+B shortcut, persisted state in localStorage, inert accessibility sync, and automatic reveal on ⌘K / Ctrl+K search.',
      'Native <details>/<summary> endpoint section accordions in the left sidebar with persisted open/closed state and automatic expansion during search or HTTP method filtering.',
      'Expanded documentation and landing page with a Migrate from Swagger guide, Traditional Swagger UI vs. Callora comparison, Studio Highlights, and GitHub Pages routing fixes.',
    ],
  },
  {
    version: 'v1.0.7',
    badge: 'Previous',
    isNew: false,
    title: 'Git Model Diff & Live Watch Mode',
    summary:
      'Track request DTO changes across Git refs and auto-reload the studio while editing backend code.',
    items: [
      'Git Model Diff (callora-diff.json) comparing request models against --diff-base (HEAD or main), with Δ sidebar badges and side-by-side Old vs. New JSON diff in the Body tab.',
      'Live Watch mode (callora init --watch and callora serve --watch) regenerating specs on save and pushing updates via Server-Sent Events (/events).',
    ],
  },
  {
    version: 'v1.0.6',
    badge: 'Foundation',
    isNew: false,
    title: 'Tectriad Organization & CLI Distribution',
    summary:
      'Migrated module paths to github.com/Tectriad/callora with automated Homebrew and cross-platform release builds.',
    items: [
      'Updated Go module path to github.com/Tectriad/callora and added Homebrew formula generation for macOS and Linux.',
      'Added multi-framework static AST and annotation scanners for Go, Spring Boot, Node.js/TypeScript, Python, and OpenAPI/Swagger imports.',
    ],
  },
]

const FRAMEWORK_TABS = [
  {
    id: 'go',
    label: 'Go (Gin / net/http)',
    description:
      'Generates docs/callora.json and docs/docs.go (embedding callora.json via //go:embed) with drop-in docs.ReadDoc and docs.SwaggerInfo.ReadDoc compatibility.',
    cli: 'callora init',
    codeTitle: 'routes/routes.go',
    code: `import (
    "<your-module>/docs"
    "github.com/Tectriad/callora"
)

func RegisterRoutes(r *gin.Engine) {
    callora.Register(r, "/callora", callora.Config{
        Title:   "My Service | Callora",
        DocFunc: docs.ReadDoc,
        SpecURL: "/callora/callora.json",
    })
}`,
  },
  {
    id: 'spring',
    label: 'Java Spring Boot',
    description:
      'Scans @RestController, @*Mapping annotations, DTOs/records, and application.properties. Automatically bundles the common Callora UI into src/main/resources/static/callora/.',
    cli: 'callora init --framework spring',
    codeTitle: 'Browser URL (served automatically by Spring Boot)',
    code: `http://localhost:8080/callora/index.html`,
  },
  {
    id: 'node',
    label: 'Node.js (Express / NestJS)',
    description:
      'Scans NestJS decorators or Express/Fastify route files along with TypeScript interfaces, outputting public/callora/callora.json and the static UI bundle.',
    cli: 'callora init --framework node',
    codeTitle: 'NestJS — src/main.ts',
    code: `import * as fs from 'fs';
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
bootstrap();`,
    secondaryCodeTitle: 'Express — app.ts',
    secondaryCode: `import express from "express";
const app = express();

app.use("/callora", express.static("public/callora"));`,
  },
  {
    id: 'python',
    label: 'Python (FastAPI / Flask)',
    description:
      'Extracts FastAPI APIRouter / Flask Blueprint paths and Pydantic BaseModel schemas into static/callora/callora.json alongside the common UI.',
    cli: 'callora init --framework python',
    codeTitle: 'main.py',
    code: `from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

app = FastAPI()
app.mount("/callora", StaticFiles(directory="static/callora", html=True), name="callora")`,
  },
]

const CLI_FLAGS = [
  { flag: '--dir', def: '.', desc: 'Root directory of the backend project to scan.' },
  { flag: '--framework', def: 'auto', desc: 'Analyzer to run: auto, go, spring, node, python, openapi.' },
  { flag: '--out', def: '(auto)', desc: 'Custom output path for callora.json.' },
  { flag: '--ui', def: 'auto', desc: 'Bundle split UI assets (index.html, styles.css, app.js, assets/logo.json, assets/logo.png) next to callora.json.' },
  { flag: '--go-docs', def: 'auto', desc: 'Generate docs/docs.go embedding callora.json for Go projects.' },
  { flag: '--title', def: '(from project)', desc: 'Override API title in callora.json and the UI.' },
  { flag: '--base-url', def: '(from config)', desc: 'Default server URL (e.g. http://localhost:8080).' },
  { flag: '--theme', def: '(system)', desc: 'Override UI theme (dark or light; defaults to light + system dark preference).' },
]

const INSTALL_OS_TABS = [
  {
    id: 'macos-brew',
    label: 'macOS / Linux (Homebrew)',
    description: 'Recommended on macOS, Linux, and WSL Bash with no Go toolchain required.',
    codeTitle: 'bash / zsh',
    code: `brew tap Tectriad/callora https://github.com/Tectriad/callora\nbrew install Tectriad/callora/callora\ncallora version`,
  },
  {
    id: 'linux-bin',
    label: 'Linux (Binary)',
    description: 'Download the prebuilt Linux tarball directly (use linux_arm64.tar.gz on ARM64).',
    codeTitle: 'bash (Linux amd64)',
    code: `mkdir -p ~/.local/bin\ncurl -fsSL https://github.com/Tectriad/callora/releases/download/v1.0.7/callora_v1.0.7_linux_amd64.tar.gz \\\n  | tar -xz -C ~/.local/bin callora\nchmod +x ~/.local/bin/callora\n\n# Add ~/.local/bin to PATH if needed:\necho 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc\nsource ~/.bashrc\ncallora version`,
  },
  {
    id: 'win-bash',
    label: 'Windows (Git Bash)',
    description: 'Install callora.exe in Git Bash on Windows (use windows_arm64.zip on ARM64).',
    codeTitle: 'Git Bash (Windows amd64)',
    code: `mkdir -p ~/bin\ncurl -fLo ~/bin/callora.zip "https://github.com/Tectriad/callora/releases/download/v1.0.7/callora_v1.0.7_windows_amd64.zip"\npowershell.exe -NoProfile -Command "Expand-Archive -Force '$HOME/bin/callora.zip' '$HOME/bin'"\nrm ~/bin/callora.zip\n\n# Add ~/bin to Git Bash PATH if needed:\necho 'export PATH="$HOME/bin:$PATH"' >> ~/.bashrc\nsource ~/.bashrc\ncallora version`,
  },
  {
    id: 'win-ps',
    label: 'Windows (PowerShell)',
    description: 'Install callora.exe natively in Windows PowerShell without Git Bash or Go.',
    codeTitle: 'PowerShell (Windows amd64)',
    code: `$binDir = "$env:LOCALAPPDATA\\callora\\bin"\nNew-Item -ItemType Directory -Force -Path $binDir | Out-Null\nInvoke-WebRequest -Uri "https://github.com/Tectriad/callora/releases/download/v1.0.7/callora_v1.0.7_windows_amd64.zip" -OutFile "$env:TEMP\\callora.zip"\nExpand-Archive -Force "$env:TEMP\\callora.zip" $binDir\nRemove-Item "$env:TEMP\\callora.zip"\n\n# Add to user PATH (reopen terminal after running once):\n[Environment]::SetEnvironmentVariable("Path", "$env:Path;$binDir", "User")\n& "$binDir\\callora.exe" version`,
  },
  {
    id: 'go-all',
    label: 'Go Install (All OS)',
    description: 'Works on macOS, Linux, and Windows Git Bash whenever Go 1.21+ is installed.',
    codeTitle: 'go install',
    code: `go install github.com/Tectriad/callora/cmd/callora@latest\n\n# macOS/Linux (zsh/bash) or Windows Git Bash:\nexport PATH="$PATH:$(go env GOPATH)/bin"\ncallora version`,
  },
]

export default function DocsPage({ initialSection, onSectionSelect }) {
  const [activeTab, setActiveTab] = useState('go')
  const [installOsTab, setInstallOsTab] = useState('macos-brew')
  const [activeSection, setActiveSection] = useState(initialSection || 'install')
  const [navFilter, setNavFilter] = useState('')

  useEffect(() => {
    if (initialSection) {
      setActiveSection(initialSection)
      const target = document.getElementById(initialSection)
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [initialSection])

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((e) => e.isIntersecting)
        if (visible?.target?.id) {
          setActiveSection(visible.target.id)
        }
      },
      { rootMargin: '-20% 0px -65% 0px' }
    )

    DOC_SECTIONS.forEach(({ id }) => {
      const el = document.getElementById(id)
      if (el) observer.observe(el)
    })

    return () => observer.disconnect()
  }, [])

  const filteredSections = useMemo(() => {
    const q = navFilter.trim().toLowerCase()
    if (!q) return DOC_SECTIONS
    return DOC_SECTIONS.filter((s) => s.label.toLowerCase().includes(q))
  }, [navFilter])

  const jumpTo = (id) => {
    setActiveSection(id)
    onSectionSelect?.(id)
    const el = document.getElementById(id)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const currentFw = FRAMEWORK_TABS.find((t) => t.id === activeTab) || FRAMEWORK_TABS[0]
  const currentInstallOs = INSTALL_OS_TABS.find((t) => t.id === installOsTab) || INSTALL_OS_TABS[0]

  return (
    <div className="container docs-layout">
      <aside className="docs-sidebar" aria-label="Documentation sections">
        <div className="docs-search-wrap">
          <Search size={14} className="docs-search-icon" />
          <input
            type="search"
            className="docs-search-input"
            aria-label="Filter documentation sections"
            placeholder="Filter sections..."
            value={navFilter}
            onChange={(e) => setNavFilter(e.target.value)}
          />
        </div>
        <div className="docs-nav-title">Documentation</div>
        {filteredSections.map((section) => (
          <button
            key={section.id}
            type="button"
            className={`docs-nav-link ${activeSection === section.id ? 'active' : ''}`}
            onClick={() => jumpTo(section.id)}
          >
            {section.label}
          </button>
        ))}
      </aside>

      <div className="docs-content">
        <header className="docs-header-card">
          <div className="docs-header-top">
            <span className="section-kicker" style={{ marginBottom: 0 }}>
              CALLORA DOCS · A PRODUCT OF TECTRIAD
            </span>
            <button
              type="button"
              className="docs-version-pill"
              onClick={() => jumpTo('release-notes')}
              title="Jump to v1.0.8 release notes"
            >
              <span className="docs-version-tag">NEW</span>
              <span>v1.0.8</span>
            </button>
          </div>
          <h1>Callora CLI &amp; Integration Guide</h1>
          <p style={{ color: 'var(--text-muted)', maxWidth: '68ch' }}>
            Install the Callora CLI, generate <code>callora.json</code> from any supported backend
            framework, and serve the common Warm Paper API Studio.
          </p>
        </header>

        <section id="install" className="docs-section">
          <h2>1. Install the Callora CLI</h2>
          <p>
            Callora compiles to a single native binary for <strong>macOS</strong>,{' '}
            <strong>Linux</strong>, and <strong>Windows</strong> with zero runtime dependencies.
            Choose your operating system below, then use <code>callora</code> across Go, Spring
            Boot, Node.js, and Python projects:
          </p>

          <div className="tab-strip" role="tablist" aria-label="Operating system install methods">
            {INSTALL_OS_TABS.map((os) => (
              <button
                key={os.id}
                type="button"
                role="tab"
                aria-selected={installOsTab === os.id}
                className={`tab-btn ${installOsTab === os.id ? 'active' : ''}`}
                onClick={() => setInstallOsTab(os.id)}
              >
                {os.label}
              </button>
            ))}
          </div>

          <p>{currentInstallOs.description}</p>
          <CodeBlock title={currentInstallOs.codeTitle} code={currentInstallOs.code} />

          <ol className="step-list">
            <li className="step-item">
              <span className="step-num">1</span>
              <div style={{ minWidth: 0 }}>
                <strong>Verify &amp; run in any project (macOS, Linux, Windows)</strong>
                <p style={{ marginTop: 4 }}>
                  Once installed, navigate to your backend repository in bash, zsh, or PowerShell
                  and run:
                </p>
                <CodeBlock
                  title="Quick start workflow"
                  code={`cd your-backend-repo\ncallora detect\ncallora init\ncallora serve --watch --port 8085`}
                />
              </div>
            </li>
            <li className="step-item">
              <span className="step-num">2</span>
              <div style={{ minWidth: 0 }}>
                <strong>Add the Go SDK (for Go servers)</strong>
                <CodeBlock
                  title="In your Go backend repo"
                  code={`go get github.com/Tectriad/callora@latest`}
                />
              </div>
            </li>
          </ol>
        </section>

        <section id="how-it-works" className="docs-section">
          <h2>2. How It Works</h2>
          <p>
            Callora decouples <strong>route &amp; schema discovery</strong> from the{' '}
            <strong>interactive UI</strong> so every backend shares one clean frontend:
          </p>

          <div className="callout">
            <Info size={18} style={{ flexShrink: 0, marginTop: 2, color: 'var(--accent)' }} />
            <div>
              <strong>One Common UI, Any Spec:</strong> The embedded studio in <code>ui/</code>{' '}
              natively parses both <strong>OpenAPI 3.0.x</strong> (<code>components.schemas</code>,{' '}
              <code>requestBody</code>) and <strong>Swagger 2.0</strong> (<code>definitions</code>,{' '}
              <code>in: &quot;body&quot;</code>) specifications.
            </div>
          </div>

          <ol className="step-list">
            <li className="step-item">
              <span className="step-num">A</span>
              <div>
                <strong>Static AST &amp; Annotation Scanning:</strong> <code>callora init</code>{' '}
                auto-detects your stack and inspects Go AST, Java Spring annotations, Express/NestJS
                decorators, or FastAPI/Flask routes to emit <code>callora.json</code>.
              </div>
            </li>
            <li className="step-item">
              <span className="step-num">B</span>
              <div>
                <strong>Go Embedding or Static Bundling:</strong> For Go apps, <code>callora init</code>{' '}
                also creates <code>docs/docs.go</code> using <code>//go:embed callora.json</code>. For
                Spring Boot, Node, and Python, it writes the split UI assets (<code>index.html</code>,{' '}
                <code>styles.css</code>, <code>app.js</code>, <code>vendor/*</code>, <code>assets/logo.json</code>, and{' '}
                <code>assets/logo.png</code>) right next to <code>callora.json</code>.
              </div>
            </li>
            <li className="step-item">
              <span className="step-num">C</span>
              <div>
                <strong>Standalone Preview:</strong> Run <code>callora serve</code> anytime to serve
                the common UI against a local JSON file or a live OpenAPI endpoint URL.
              </div>
            </li>
          </ol>
        </section>

        <section id="frameworks" className="docs-section">
          <h2>3. Framework Integration Guides</h2>
          <p>Select your backend framework to generate <code>callora.json</code> and serve the UI:</p>

          <div className="tab-strip" role="tablist" aria-label="Backend frameworks">
            {FRAMEWORK_TABS.map((fw) => (
              <button
                key={fw.id}
                type="button"
                role="tab"
                aria-selected={activeTab === fw.id}
                className={`tab-btn ${activeTab === fw.id ? 'active' : ''}`}
                onClick={() => setActiveTab(fw.id)}
              >
                {fw.label}
              </button>
            ))}
          </div>

          <p>{currentFw.description}</p>
          <CodeBlock title="Generate specification" code={currentFw.cli} />
          <CodeBlock title={currentFw.codeTitle} code={currentFw.code} />
          {currentFw.secondaryCode && (
            <CodeBlock title={currentFw.secondaryCodeTitle} code={currentFw.secondaryCode} />
          )}
        </section>

        <section id="migrate-swagger" className="docs-section">
          <h2>4. Migrate from Swagger</h2>
          <p>
            Callora supports both <strong>Swagger 2.0</strong> (<code>definitions</code>,{' '}
            <code>in: &quot;body&quot;</code>) and <strong>OpenAPI 3.0.x</strong> specs natively,
            so you can switch from Swagger UI or <code>swaggo</code> incrementally without rewriting
            your API annotations.
          </p>

          <ol className="step-list">
            <li className="step-item">
              <span className="step-num">1</span>
              <div style={{ minWidth: 0 }}>
                <strong>Go (<code>swaggo/swag</code> + <code>gin-swagger</code>)</strong>
                <p style={{ marginTop: 4 }}>
                  Run <code>callora init</code> in your repo — it reads existing <code>swaggo</code>{' '}
                  comments and Go structs to emit <code>docs/callora.json</code> and{' '}
                  <code>docs/docs.go</code> with drop-in <code>docs.SwaggerInfo.ReadDoc</code> and{' '}
                  <code>docs.ReadDoc</code> compatibility. Replace <code>ginSwagger.WrapHandler</code>{' '}
                  with <code>callora.Register</code>:
                </p>
                <CodeBlock
                  title="routes/routes.go (Before → After)"
                  code={`// Before (gin-swagger)\n// r.GET("/swagger/*any", ginSwagger.WrapHandler(swaggerFiles.Handler))\n\n// After (Callora)\ncallora.Register(r, "/callora", callora.Config{\n    Title:   "My Service | Callora",\n    DocFunc: docs.SwaggerInfo.ReadDoc, // or docs.ReadDoc\n    SpecURL: "/callora/callora.json",\n})`}
                />
              </div>
            </li>
            <li className="step-item">
              <span className="step-num">2</span>
              <div style={{ minWidth: 0 }}>
                <strong>Existing <code>swagger.json</code> / <code>swagger.yaml</code> / <code>openapi.json</code></strong>
                <p style={{ marginTop: 4 }}>
                  Already have a generated Swagger or OpenAPI file? Import it directly or preview it
                  standalone with zero backend code changes:
                </p>
                <CodeBlock
                  title="Import or preview existing spec"
                  code={`# Import swagger.json / swagger.yaml / openapi.json and emit Callora assets\ncallora init --framework openapi\n\n# Or launch Callora Studio against an existing spec file\ncallora serve --file docs/swagger.json --port 8085`}
                />
              </div>
            </li>
            <li className="step-item">
              <span className="step-num">3</span>
              <div style={{ minWidth: 0 }}>
                <strong>SpringDoc / Express Swagger UI / FastAPI</strong>
                <p style={{ marginTop: 4 }}>
                  Preview any live Swagger/OpenAPI JSON endpoint right away, or bundle the static
                  Callora studio directory directly into your app:
                </p>
                <CodeBlock
                  title="Live preview or static bundle"
                  code={`# Preview a live SpringDoc / FastAPI / Swagger JSON endpoint\ncallora serve --url http://localhost:8080/v3/api-docs --port 8085\n\n# Or bundle static Callora UI files (spring | node | python)\ncallora init --framework spring --ui`}
                />
              </div>
            </li>
          </ol>
        </section>

        <section id="cli-reference" className="docs-section">
          <h2>5. CLI Reference</h2>
          <p>Core commands available in <code>callora</code>:</p>

          <CodeBlock
            title="Common commands"
            code={`# Auto-detect project and generate callora.json (+ docs.go or static UI)\ncallora init\n\n# Preview any local callora.json / swagger.json / openapi.json\ncallora serve --file docs/callora.json --port 8085\n\n# Preview a live SpringDoc / FastAPI OpenAPI endpoint\ncallora serve --url http://localhost:8080/v3/api-docs --port 8085\n\n# Inspect detected stack and endpoint counts without writing files\ncallora detect`}
          />

          <h3><code>callora init</code> Flags</h3>
          <div className="table-scroll">
            <table className="cli-table">
              <thead>
                <tr>
                  <th scope="col">Flag</th>
                  <th scope="col">Default</th>
                  <th scope="col">Description</th>
                </tr>
              </thead>
              <tbody>
                {CLI_FLAGS.map((row) => (
                  <tr key={row.flag}>
                    <td><code>{row.flag}</code></td>
                    <td><code>{row.def}</code></td>
                    <td style={{ color: 'var(--text-muted)' }}>{row.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="release-notes" className="docs-section" style={{ borderBottom: 'none' }}>
          <h2>6. Release Notes</h2>
          <p>
            Track recent updates across the Callora CLI, embedded studio UI, and documentation site:
          </p>

          <div className="release-list">
            {RELEASE_NOTES.map((rel) => (
              <article
                key={rel.version}
                className={`release-card ${rel.isNew ? 'release-card-new' : ''}`}
              >
                <div className="release-card-head">
                  <div className="release-card-title-row">
                    <span className="release-version-code">{rel.version}</span>
                    <span className={`release-badge ${rel.isNew ? 'release-badge-new' : ''}`}>
                      {rel.badge}
                    </span>
                  </div>
                  <h3>{rel.title}</h3>
                  <p className="release-summary">{rel.summary}</p>
                </div>
                <ul className="release-items">
                  {rel.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
