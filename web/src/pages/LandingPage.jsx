import { useState } from 'react'
import {
  ArrowRight,
  Check,
  Code2,
  Copy,
  ExternalLink,
  FileCode2,
  FolderTree,
  GitCompare,
  History,
  KeyRound,
  Layers,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  X,
  Zap,
} from 'lucide-react'
import BrandLogo from '../components/BrandLogo'

const PREVIEW_ENDPOINTS = [
  {
    id: 'health',
    method: 'get',
    label: 'GET',
    path: '/api/v1/health',
    time: '14ms',
    status: '200 OK',
    auth: 'Public',
    headers: { Accept: 'application/json' },
    body: null,
    response: { status: 'healthy', db: 'connected', uptime: '99.98%' },
    curl: 'curl -s http://localhost:8080/api/v1/health \\\n  -H "Accept: application/json"',
  },
  {
    id: 'orders',
    method: 'post',
    label: 'POST',
    path: '/api/v1/orders',
    time: '38ms',
    status: '201 Created',
    auth: 'Bearer JWT',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer {{token}}' },
    body: { customer_email: 'user@example.com', amount: 240, currency: 'USD' },
    response: { id: 'ord_9481', customer_email: 'user@example.com', amount: 240, paid: true },
    curl: 'curl -X POST http://localhost:8080/api/v1/orders \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer $TOKEN" \\\n  -d \'{"customer_email":"user@example.com","amount":240,"currency":"USD"}\'',
  },
  {
    id: 'users',
    method: 'put',
    label: 'PUT',
    path: '/api/v1/users/{id}',
    time: '29ms',
    status: '200 OK',
    auth: 'Bearer JWT',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer {{token}}' },
    body: { role: 'admin', active: true },
    response: { id: 'usr_102', role: 'admin', updated: true },
    curl: 'curl -X PUT http://localhost:8080/api/v1/users/102 \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer $TOKEN" \\\n  -d \'{"role":"admin","active":true}\'',
  },
  {
    id: 'profile',
    method: 'patch',
    label: 'PATCH',
    path: '/api/v1/profile',
    time: '22ms',
    status: '200 OK',
    auth: 'Bearer JWT',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer {{token}}' },
    body: { theme: 'dark' },
    response: { updated: true, theme: 'dark' },
    curl: 'curl -X PATCH http://localhost:8080/api/v1/profile \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer $TOKEN" \\\n  -d \'{"theme":"dark"}\'',
  },
  {
    id: 'items',
    method: 'delete',
    label: 'DEL',
    path: '/api/v1/items/{id}',
    time: '19ms',
    status: '200 OK',
    auth: 'Bearer JWT',
    headers: { Authorization: 'Bearer {{token}}' },
    body: null,
    response: { deleted: true, id: 'itm_55' },
    curl: 'curl -X DELETE http://localhost:8080/api/v1/items/55 \\\n  -H "Authorization: Bearer $TOKEN"',
  },
]

const INSTALL_OPTIONS = [
  {
    id: 'brew-head',
    label: 'Homebrew (main)',
    cmd: 'brew tap Tectriad/callora https://github.com/Tectriad/callora && brew install --HEAD Tectriad/callora/callora',
  },
  {
    id: 'brew',
    label: 'Homebrew',
    cmd: 'brew tap Tectriad/callora https://github.com/Tectriad/callora && brew install Tectriad/callora/callora',
  },
  {
    id: 'linux',
    label: 'Linux (Binary)',
    cmd: 'mkdir -p ~/.local/bin && curl -fsSL https://github.com/Tectriad/callora/releases/download/v1.0.7/callora_v1.0.7_linux_amd64.tar.gz | tar -xz -C ~/.local/bin callora',
  },
  {
    id: 'win-bash',
    label: 'Windows (Git Bash)',
    cmd: 'mkdir -p ~/bin && curl -fLo ~/bin/callora.zip https://github.com/Tectriad/callora/releases/download/v1.0.7/callora_v1.0.7_windows_amd64.zip && powershell.exe -NoProfile -Command "Expand-Archive -Force \'$HOME/bin/callora.zip\' \'$HOME/bin\'" && rm ~/bin/callora.zip',
  },
  {
    id: 'go',
    label: 'Go Install',
    cmd: 'go install github.com/Tectriad/callora/cmd/callora@latest',
  },
]

const WORKFLOW_STEPS = [
  {
    id: 'detect',
    step: '01',
    title: 'Detect stack & routes',
    summary: 'Inspects AST, decorators, and annotations statically without booting your server or database.',
    command: 'callora detect',
    output: [
      '✓ Detected framework: Gin (Go 1.24)',
      '✓ Found 14 handlers across 3 route groups',
      '✓ Resolved 9 DTO structs & Bearer auth middleware',
      '→ Suggested output: docs/callora.json + docs/docs.go',
    ],
    badge: 'Static AST Analysis',
  },
  {
    id: 'init',
    step: '02',
    title: 'Generate OpenAPI & split UI',
    summary: 'Emits portable OpenAPI 3.0.3 specs, Go embed docs, or self-contained static UI assets.',
    command: 'callora init --title "Orders API"',
    output: [
      '✓ Wrote docs/callora.json (OpenAPI 3.0.3 · 14 endpoints)',
      '✓ Generated docs/docs.go (//go:embed callora.json)',
      '✓ Ready to mount via callora.Register(router, "/callora")',
    ],
    badge: 'docs/callora.json',
  },
  {
    id: 'serve',
    step: '03',
    title: 'Launch API Studio',
    summary: 'Open a fast, Postman-clean studio locally or serve directly alongside your backend.',
    command: 'callora serve --port 8085',
    output: [
      '● Callora API Studio running at http://localhost:8085/callora',
      '● Loaded spec: ./docs/callora.json (14 operations)',
      '● Features: {{token}} vars, DTO mock payloads, cURL export',
    ],
    badge: 'localhost:8085/callora',
  },
]

const FRAMEWORK_SHOWCASE = [
  {
    id: 'go',
    label: 'Go',
    stack: 'Gin · Echo · Fiber · Chi · net/http',
    outputDir: 'docs/callora.json + docs/docs.go',
    snippet: `// @Summary Create order
// @Router /api/v1/orders [post]
v1.POST("/orders", authMiddleware, func(c *gin.Context) {
    var req CreateOrderRequest
    if err := c.ShouldBindJSON(&req); err != nil { ... }
    c.JSON(http.StatusCreated, OrderResponse{...})
})`,
    detected: 'POST /api/v1/orders · Body: CreateOrderRequest · Auth: Bearer',
  },
  {
    id: 'spring',
    label: 'Spring Boot',
    stack: 'Java · Kotlin · @RestController',
    outputDir: 'src/main/resources/static/callora/',
    snippet: `@RestController
@RequestMapping("/api/v1/orders")
public class OrderController {
    @PostMapping
    public ResponseEntity<OrderDto> create(
        @Valid @RequestBody CreateOrderDto body
    ) { ... }
}`,
    detected: 'POST /api/v1/orders · Body: CreateOrderDto · Validated DTO',
  },
  {
    id: 'node',
    label: 'Node.js / TS',
    stack: 'Express · Fastify · NestJS',
    outputDir: 'public/callora/',
    snippet: `@Controller('api/v1/orders')
export class OrdersController {
  @Post()
  create(@Body() dto: CreateOrderDto): OrderResponse {
    return this.ordersService.create(dto);
  }
}`,
    detected: 'POST /api/v1/orders · Body: CreateOrderDto · TypeScript AST',
  },
  {
    id: 'python',
    label: 'Python',
    stack: 'FastAPI · Flask',
    outputDir: 'static/callora/',
    snippet: `@router.post("/api/v1/orders", response_model=OrderOut)
async def create_order(payload: OrderCreate):
    return await service.create(payload)`,
    detected: 'POST /api/v1/orders · Body: OrderCreate (Pydantic) · Async',
  },
]

const SWAGGER_VS_CALLORA = {
  swagger: [
    'Stacked accordion forms and visual clutter make JSON payloads tiring to inspect',
    'Re-entering Bearer tokens manually across endpoints and sessions',
    'Often requires booting the app or maintaining verbose boilerplate annotations',
    'No built-in visibility into how request DTOs changed in your current branch',
  ],
  callora: [
    'Warm Paper split-pane workspace: collapsible sidebar, request builder, and clean JSON inspector',
    'Shared {{token}} variables, HttpOnly cookie support, and one-click token capture from responses',
    'Static AST & annotation scan (callora init) or instant preview of any swagger.json / openapi.json',
    'Git Model Diff (Δ) and --watch live reload on save keep docs synced while you code',
  ],
}

const STUDIO_HIGHLIGHTS = [
  {
    icon: KeyRound,
    kicker: 'AUTH & VARIABLES',
    title: 'Zero-friction token flow',
    desc: 'Save {{token}} or {{baseUrl}} once, send HttpOnly session cookies via credentials: include, or capture JWTs straight from a login response in one click.',
  },
  {
    icon: GitCompare,
    kicker: 'GIT MODEL DIFF',
    title: 'Spot DTO changes instantly',
    desc: 'Compare request models against HEAD or main, highlight modified endpoints with Δ badges, and inspect old vs. new JSON payloads side by side.',
  },
  {
    icon: RefreshCw,
    kicker: 'LIVE WATCH',
    title: 'Auto-reloads on save',
    desc: 'Run callora serve --watch while editing handlers or DTOs. Specs regenerate in the background and push updates to the studio over SSE.',
  },
  {
    icon: History,
    kicker: 'TESTER WORKFLOW',
    title: 'Mock bodies, history & cURL',
    desc: 'Generate schema-backed mock JSON payloads, format bodies, revisit recent requests in History, and copy ready-to-run cURL commands.',
  },
]

function renderColoredJson(obj) {
  const entries = Object.entries(obj)
  return (
    <>
      <span className="json-punct">{'{\n'}</span>
      {entries.map(([key, val], idx) => {
        const comma = idx < entries.length - 1 ? ',' : ''
        let valNode = null
        if (typeof val === 'string') {
          valNode = <span className="json-string">"{val}"</span>
        } else if (typeof val === 'number') {
          valNode = <span className="json-number">{val}</span>
        } else {
          valNode = <span className="json-bool">{String(val)}</span>
        }
        return (
          <span key={key}>
            {'  '}
            <span className="json-key">"{key}"</span>
            <span className="json-punct">: </span>
            {valNode}
            <span className="json-punct">{comma + '\n'}</span>
          </span>
        )
      })}
      <span className="json-punct">{'}'}</span>
    </>
  )
}

export default function LandingPage({ onNavigate }) {
  const [selectedId, setSelectedId] = useState('orders')
  const [previewTab, setPreviewTab] = useState('response')
  const [installTab, setInstallTab] = useState('brew-head')
  const [copiedInstall, setCopiedInstall] = useState(false)
  const [sendCount, setSendCount] = useState(0)
  const [activeStepId, setActiveStepId] = useState('detect')
  const [activeFwId, setActiveFwId] = useState('go')

  const activeEp = PREVIEW_ENDPOINTS.find((e) => e.id === selectedId) || PREVIEW_ENDPOINTS[0]
  const activeInstall = INSTALL_OPTIONS.find((i) => i.id === installTab) || INSTALL_OPTIONS[0]
  const activeStep = WORKFLOW_STEPS.find((s) => s.id === activeStepId) || WORKFLOW_STEPS[0]
  const activeFw = FRAMEWORK_SHOWCASE.find((f) => f.id === activeFwId) || FRAMEWORK_SHOWCASE[0]

  const copyInstall = async () => {
    try {
      await navigator.clipboard.writeText(activeInstall.cmd)
      setCopiedInstall(true)
      setTimeout(() => setCopiedInstall(false), 1500)
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <>
      {/* Editorial Hero + Full-Width Showcase */}
      <section className="hero-modern">
        <div className="hero-grid-bg" aria-hidden="true" />
        <div className="container hero-modern-inner">
          <div className="hero-centered">
            <button
              type="button"
              className="hero-announcement"
              onClick={() => onNavigate('docs', 'migrate-swagger')}
            >
              <span className="hero-announcement-brand">
                <BrandLogo size={18} />
                <span>Callora v1</span>
              </span>
              <span className="hero-announcement-sep" aria-hidden="true" />
              <span className="hero-announcement-text">A new UI for API testing — not another Swagger UI</span>
              <ArrowRight size={13} />
            </button>

            <h1 className="hero-display-title">
              API testing made simple,{' '}
              <span className="hero-title-accent">a new look beyond Swagger UI.</span>
            </h1>

            <p className="hero-display-subtitle">
              Skip the cluttered, dated Swagger pages. Callora scans Go, Spring Boot, Express, NestJS, or FastAPI codebases
              and ships a calm, Postman-clean Warm Paper studio with <code>{'{{token}}'}</code> auth, mock DTOs, and cURL built in.
            </p>

            <div className="hero-cta-center">
              <button
                type="button"
                className="btn-primary btn-lg"
                onClick={() => onNavigate('docs', 'install')}
              >
                <span>Get Started</span>
                <ArrowRight size={16} />
              </button>
              <button
                type="button"
                className="btn-secondary btn-lg"
                onClick={() => onNavigate('docs', 'migrate-swagger')}
              >
                <Sparkles size={15} />
                <span>Migrate from Swagger</span>
              </button>
              <button
                type="button"
                className="btn-secondary btn-lg"
                onClick={() => onNavigate('docs', 'cli-reference')}
              >
                <Terminal size={15} />
                <span>CLI Reference</span>
              </button>
            </div>

            <div className="hero-install-box" aria-label="Install Callora CLI">
              <div className="hero-install-tabs" role="tablist" aria-label="Installation method">
                {INSTALL_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={installTab === opt.id}
                    className={`hero-install-tab ${installTab === opt.id ? 'active' : ''}`}
                    onClick={() => {
                      setInstallTab(opt.id)
                      setCopiedInstall(false)
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="hero-install-cmd-row">
                <span className="hero-install-prompt" aria-hidden="true">$</span>
                <code>{activeInstall.cmd}</code>
                <button type="button" className="code-copy-btn" onClick={copyInstall}>
                  {copiedInstall ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedInstall ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            <div className="hero-proof-strip">
              <span className="hero-meta-item"><ShieldCheck size={15} /> Zero runtime dependencies</span>
              <span className="hero-meta-item"><FileCode2 size={15} /> Generates <code>docs.go</code> for Go</span>
              <span className="hero-meta-item"><Layers size={15} /> Static AST &amp; annotation scan</span>
              <span className="hero-meta-item"><Sparkles size={15} /> Auto mock DTO payloads</span>
            </div>
          </div>

          {/* Full-Width Interactive Studio Showcase */}
          <div className="hero-showcase-frame">
            <div className="studio-preview-wrap">
              <div className="studio-preview" aria-label="Interactive Callora UI Preview">
                <div className="studio-preview-topbar">
                  <div className="studio-preview-brand">
                    <span className="brand-logo-box" style={{ width: 20, height: 20 }}>
                      <BrandLogo size={20} />
                    </span>
                    <span>Callora Studio</span>
                    <span className="preview-env-chip">
                      <span className="preview-env-dot" aria-hidden="true" />
                      Local :8080
                    </span>
                  </div>
                  <div className="studio-preview-topbar-right">
                    <span className="preview-auth-chip">
                      <ShieldCheck size={12} />
                      {activeEp.auth}
                    </span>
                    <span className="preview-spec-chip">callora.json · 5 routes</span>
                  </div>
                </div>

                <div className="studio-preview-body studio-preview-body-wide">
                  <div className="studio-preview-sidebar">
                    <div className="preview-sidebar-label">Endpoints</div>
                    {PREVIEW_ENDPOINTS.map((ep) => (
                      <button
                        key={ep.id}
                        type="button"
                        className={`sidebar-item endpoint ${ep.method} ${ep.id === selectedId ? 'selected' : ''}`}
                        onClick={() => {
                          setSelectedId(ep.id)
                          setPreviewTab('response')
                        }}
                      >
                        <span className={`method ${ep.method}`}>{ep.label}</span>
                        <span className="sidebar-item-path">{ep.path}</span>
                      </button>
                    ))}
                  </div>

                  <div className="studio-preview-main">
                    <div className="preview-url-row">
                      <span className={`method ${activeEp.method}`}>{activeEp.label}</span>
                      <div className="preview-url-box">http://localhost:8080{activeEp.path}</div>
                      <button
                        type="button"
                        className="btn-send"
                        onClick={() => {
                          setSendCount((c) => c + 1)
                          setPreviewTab('response')
                        }}
                      >
                        Send
                      </button>
                    </div>

                    <div className="preview-subtabs" role="tablist" aria-label="Preview request inspector">
                      {[
                        { id: 'response', label: 'Response' },
                        { id: 'body', label: 'Body' },
                        { id: 'headers', label: 'Headers' },
                        { id: 'curl', label: 'cURL' },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={previewTab === tab.id}
                          className={`preview-subtab ${previewTab === tab.id ? 'active' : ''}`}
                          onClick={() => setPreviewTab(tab.id)}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {previewTab === 'response' && (
                      <>
                        <div className="preview-response-meta">
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                            <span className="status s2xx">{activeEp.status}</span>
                            <span style={{ color: 'var(--text-muted)' }}>
                              Time: <span className="time fast">{activeEp.time}</span>
                            </span>
                          </span>
                          {sendCount > 0 && (
                            <span className="preview-sent-counter">
                              Sent #{sendCount}
                            </span>
                          )}
                        </div>
                        <pre className="preview-json">{renderColoredJson(activeEp.response)}</pre>
                      </>
                    )}

                    {previewTab === 'body' && (
                      <pre className="preview-json">
                        {activeEp.body
                          ? renderColoredJson(activeEp.body)
                          : <span className="json-punct">// No request body for {activeEp.label}</span>}
                      </pre>
                    )}

                    {previewTab === 'headers' && (
                      <pre className="preview-json">{renderColoredJson(activeEp.headers)}</pre>
                    )}

                    {previewTab === 'curl' && (
                      <pre className="preview-json">{activeEp.curl}</pre>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive 3-Step CLI Workflow Split */}
      <section className="section">
        <div className="container">
          <div className="section-head-split">
            <div>
              <span className="section-kicker">WORKFLOW</span>
              <h2 className="section-heading">Three commands from source code to interactive docs</h2>
            </div>
            <p className="section-lead" style={{ marginBottom: 0 }}>
              No annotations boilerplate to maintain by hand. Inspect routes statically, emit your spec,
              and serve the same Warm Paper studio everywhere.
            </p>
          </div>

          <div className="workflow-split">
            <div className="workflow-steps" role="tablist" aria-label="CLI workflow steps">
              {WORKFLOW_STEPS.map((item) => {
                const isActive = activeStepId === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`workflow-step-btn ${isActive ? 'active' : ''}`}
                    onClick={() => setActiveStepId(item.id)}
                  >
                    <span className="workflow-step-num">{item.step}</span>
                    <div className="workflow-step-copy">
                      <span className="workflow-step-title">{item.title}</span>
                      <span className="workflow-step-desc">{item.summary}</span>
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="cli-terminal" aria-live="polite">
              <div className="cli-terminal-header">
                <div className="cli-terminal-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
                <span className="cli-terminal-title">zsh — callora</span>
                <span className="cli-terminal-badge">{activeStep.badge}</span>
              </div>
              <div className="cli-terminal-body">
                <div className="cli-terminal-cmd">
                  <span className="cli-prompt">$</span>
                  <code>{activeStep.command}</code>
                </div>
                <div className="cli-terminal-output">
                  {activeStep.output.map((line) => (
                    <div key={line} className="cli-output-line">
                      {line}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Modern Bento Capabilities & Polyglot Showcase */}
      <section className="section section-muted">
        <div className="container">
          <span className="section-kicker">ARCHITECTURE</span>
          <h2 className="section-heading">Built for polyglot backends without Swagger UI noise</h2>
          <p className="section-lead">
            One fast Go binary scans backend frameworks natively and outputs the exact assets each stack needs.
          </p>

          <div className="bento-grid">
            {/* Wide Interactive Polyglot Scanner Tile */}
            <article className="bento-card bento-span-2">
              <div className="bento-card-header">
                <div>
                  <span className="card-step">POLYGLOT SCANNER</span>
                  <h3>Understands your native router &amp; DTOs</h3>
                </div>
                <div className="bento-fw-pills" role="tablist" aria-label="Select backend framework">
                  {FRAMEWORK_SHOWCASE.map((fw) => (
                    <button
                      key={fw.id}
                      type="button"
                      role="tab"
                      aria-selected={activeFwId === fw.id}
                      className={`bento-fw-pill ${activeFwId === fw.id ? 'active' : ''}`}
                      onClick={() => setActiveFwId(fw.id)}
                    >
                      {fw.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bento-fw-preview">
                <div className="bento-fw-meta">
                  <span className="bento-fw-stack"><Code2 size={14} /> {activeFw.stack}</span>
                  <span className="bento-fw-out">→ <code>{activeFw.outputDir}</code></span>
                </div>
                <pre className="bento-code-sample"><code>{activeFw.snippet}</code></pre>
                <div className="bento-detected-bar">
                  <Check size={14} />
                  <span>{activeFw.detected}</span>
                </div>
              </div>
            </article>

            {/* Compact Tile 1 */}
            <article className="bento-card">
              <div className="bento-icon-badge">
                <Zap size={18} />
              </div>
              <span className="card-step">ZERO RUNTIME DEPS</span>
              <h3>Single binary, static scan</h3>
              <p>
                Parses Go AST, Java annotations, TypeScript decorators, and Python routers offline — no live server or JVM startup required.
              </p>
              <div className="bento-card-foot">
                <code>callora detect --dir .</code>
              </div>
            </article>

            {/* Compact Tile 2 */}
            <article className="bento-card">
              <div className="bento-icon-badge">
                <FileCode2 size={18} />
              </div>
              <span className="card-step">DUAL SPEC SUPPORT</span>
              <h3>OpenAPI 3.0.3 &amp; Swagger 2.0</h3>
              <p>
                Resolves nested <code>$ref</code> DTOs, synthesizes ready-to-edit mock JSON bodies, and writes <code>docs/docs.go</code> automatically for Go.
              </p>
              <div className="bento-card-foot">
                <code>docs/callora.json</code>
              </div>
            </article>

            {/* Wide File Tree Tile */}
            <article className="bento-card bento-span-2">
              <div className="bento-split-ui">
                <div className="bento-split-copy">
                  <div className="bento-icon-badge">
                    <FolderTree size={18} />
                  </div>
                  <span className="card-step">PORTABLE SPLIT UI</span>
                  <h3>Drop into Go middleware or any static directory</h3>
                  <p>
                    Mount directly in Gin with <code>callora.Register(r, &quot;/callora&quot;)</code>, or serve the emitted static bundle from Spring Boot, Express, NestJS, or FastAPI.
                  </p>
                  <button
                    type="button"
                    className="bento-inline-link"
                    onClick={() => onNavigate('docs', 'frameworks')}
                  >
                    <span>See framework integration guides</span>
                    <ArrowRight size={14} />
                  </button>
                </div>

                <div className="bento-file-tree" aria-label="Generated static UI files">
                  <div className="file-tree-row file-tree-root">callora/</div>
                  <div className="file-tree-row"><span>├── index.html</span><em>Studio shell</em></div>
                  <div className="file-tree-row"><span>├── styles.css</span><em>Warm Paper theme</em></div>
                  <div className="file-tree-row"><span>├── app.js</span><em>Interactive tester</em></div>
                  <div className="file-tree-row"><span>├── callora.json</span><em>OpenAPI 3.0.3 spec</em></div>
                  <div className="file-tree-row"><span>├── vendor/lucide.min.js</span><em>Offline icons</em></div>
                  <div className="file-tree-row"><span>├── vendor/lottie_light.min.js</span><em>Lottie runtime</em></div>
                  <div className="file-tree-row"><span>├── assets/logo.json</span><em>Animated brand mark</em></div>
                  <div className="file-tree-row"><span>└── assets/logo.png</span><em>Favicon &amp; fallback</em></div>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Closing CTA Banner */}
      <section className="section">
        <div className="container">
          <div className="section-head-split">
            <div>
              <span className="section-kicker">A FRESH LOOK FOR API DOCS</span>
              <h2 className="section-heading">Why teams switch from the normal Swagger UI</h2>
            </div>
            <p className="section-lead" style={{ marginBottom: 0 }}>
              Designed for everyday debugging rather than just static reference pages — keep your OpenAPI or Swagger spec, upgrade the experience.
            </p>
          </div>

          <div className="compare-grid">
            <article className="compare-card compare-card-muted">
              <span className="compare-pill">Traditional Swagger UI</span>
              <h3>Heavy forms, noisy chrome</h3>
              <ul className="compare-list">
                {SWAGGER_VS_CALLORA.swagger.map((item) => (
                  <li key={item}>
                    <X size={15} className="compare-icon-muted" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </article>

            <article className="compare-card compare-card-featured">
              <span className="compare-pill compare-pill-accent">Callora Studio</span>
              <h3>API testing made simple</h3>
              <ul className="compare-list">
                {SWAGGER_VS_CALLORA.callora.map((item) => (
                  <li key={item}>
                    <Check size={15} className="compare-icon-accent" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </article>
          </div>

          <div className="highlights-grid">
            {STUDIO_HIGHLIGHTS.map((item) => {
              const Icon = item.icon
              return (
                <article key={item.kicker} className="highlight-card">
                  <div className="bento-icon-badge">
                    <Icon size={17} />
                  </div>
                  <span className="card-step">{item.kicker}</span>
                  <h3>{item.title}</h3>
                  <p>{item.desc}</p>
                </article>
              )
            })}
          </div>
        </div>
      </section>

      <section className="section section-muted">
        <div className="container">
          <div className="cta-banner">
            <div className="cta-banner-copy">
              <span className="section-kicker">READY IN 30 SECONDS</span>
              <h2>Give your APIs a cleaner studio.</h2>
              <p>
                Install Callora via Homebrew or Go, scan your backend or import your existing <code>swagger.json</code>, and serve an interface your team enjoys using.
              </p>
            </div>
            <div className="cta-banner-actions">
              <button
                type="button"
                className="btn-primary btn-lg"
                onClick={() => onNavigate('docs', 'install')}
              >
                <span>Read Install Guide</span>
                <ArrowRight size={16} />
              </button>
              <button
                type="button"
                className="btn-secondary btn-lg"
                onClick={() => onNavigate('docs', 'migrate-swagger')}
              >
                <span>Migrate from Swagger</span>
                <ArrowRight size={15} />
              </button>
              <a
                className="btn-secondary btn-lg"
                href="https://github.com/Tectriad/callora"
                target="_blank"
                rel="noreferrer"
              >
                <span>Star on GitHub</span>
                <ExternalLink size={15} />
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
