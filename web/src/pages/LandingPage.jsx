import { useState } from 'react'
import { ArrowRight, Check, Copy, FileCode2, Layers, ShieldCheck, Terminal, Zap } from 'lucide-react'
import LottieLogo from '../components/LottieLogo'

const PREVIEW_ENDPOINTS = [
  {
    id: 'health',
    method: 'get',
    label: 'GET',
    path: '/api/v1/health',
    time: '18ms',
    status: '200 OK',
    headers: { Accept: 'application/json' },
    body: null,
    response: { status: 'healthy', db: 'connected', uptime: '99.98%' },
  },
  {
    id: 'orders',
    method: 'post',
    label: 'POST',
    path: '/api/v1/orders',
    time: '42ms',
    status: '201 Created',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer {{token}}' },
    body: { customer_email: 'user@example.com', amount: 240 },
    response: { id: 'ord_9481', customer_email: 'user@example.com', amount: 240, paid: true },
  },
  {
    id: 'users',
    method: 'put',
    label: 'PUT',
    path: '/api/v1/users/{id}',
    time: '31ms',
    status: '200 OK',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer {{token}}' },
    body: { role: 'admin' },
    response: { id: 'usr_102', role: 'admin', updated: true },
  },
  {
    id: 'profile',
    method: 'patch',
    label: 'PATCH',
    path: '/api/v1/profile',
    time: '27ms',
    status: '200 OK',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer {{token}}' },
    body: { theme: 'dark' },
    response: { updated: true, theme: 'dark' },
  },
  {
    id: 'items',
    method: 'delete',
    label: 'DEL',
    path: '/api/v1/items/{id}',
    time: '24ms',
    status: '200 OK',
    headers: { Authorization: 'Bearer {{token}}' },
    body: null,
    response: { deleted: true, id: 'itm_55' },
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
  const [copiedInstall, setCopiedInstall] = useState(false)
  const [sendCount, setSendCount] = useState(0)

  const activeEp = PREVIEW_ENDPOINTS.find((e) => e.id === selectedId) || PREVIEW_ENDPOINTS[0]
  const installCmd = 'brew tap Tectriad/callora https://github.com/Tectriad/callora && brew install callora'

  const copyInstall = async () => {
    try {
      await navigator.clipboard.writeText(installCmd)
      setCopiedInstall(true)
      setTimeout(() => setCopiedInstall(false), 1500)
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <div className="hero-badge-row">
              <div className="hero-logo-pill">
                <span className="brand-logo-box" style={{ width: 26, height: 26, border: '1px solid var(--border)' }}>
                  <LottieLogo size={20} />
                </span>
                <span>Callora v1</span>
              </div>
              <span className="hero-eyebrow">OpenAPI 3.0.3 + Swagger 2.0</span>
            </div>

            <h1 className="hero-title">
              Postman-clean API studio generated straight from your backend.
            </h1>

            <p className="hero-subtitle">
              Scan Go, Spring Boot, Express/NestJS, or FastAPI/Flask codebases with one CLI command.
              Generate a portable <code>callora.json</code> and serve a fast, zero-clutter API testing studio.
            </p>

            <div className="hero-cta-row">
              <button
                type="button"
                className="btn-primary"
                onClick={() => onNavigate('docs', 'install')}
              >
                <span>Install CLI &amp; Docs</span>
                <ArrowRight size={16} />
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onNavigate('docs', 'how-it-works')}
              >
                <span>How It Works</span>
              </button>
            </div>

            <div className="install-pill">
              <code>{installCmd}</code>
              <button type="button" className="code-copy-btn" onClick={copyInstall}>
                {copiedInstall ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedInstall ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <div className="hero-meta-strip">
              <span className="hero-meta-item"><ShieldCheck size={15} /> Zero runtime dependencies</span>
              <span className="hero-meta-item"><FileCode2 size={15} /> Generates <code>docs.go</code> for Go</span>
              <span className="hero-meta-item"><Layers size={15} /> Offline-ready split UI</span>
            </div>
          </div>

          {/* Container-aware Interactive Studio Preview */}
          <div className="studio-preview-wrap">
            <div className="studio-preview" aria-label="Interactive Callora UI Preview">
              <div className="studio-preview-topbar">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                  <span className="brand-logo-box" style={{ width: 24, height: 24, padding: 2 }}>
                    <LottieLogo size={18} />
                  </span>
                  Callora Studio
                </span>
                <span style={{ opacity: 0.78, fontFamily: 'var(--font-mono)' }}>callora.json</span>
              </div>

              <div className="studio-preview-body">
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
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {ep.path}
                      </span>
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
                    <button
                      type="button"
                      role="tab"
                      aria-selected={previewTab === 'response'}
                      className={`preview-subtab ${previewTab === 'response' ? 'active' : ''}`}
                      onClick={() => setPreviewTab('response')}
                    >
                      Response
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={previewTab === 'body'}
                      className={`preview-subtab ${previewTab === 'body' ? 'active' : ''}`}
                      onClick={() => setPreviewTab('body')}
                    >
                      Body
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={previewTab === 'headers'}
                      className={`preview-subtab ${previewTab === 'headers' ? 'active' : ''}`}
                      onClick={() => setPreviewTab('headers')}
                    >
                      Headers
                    </button>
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
                          <span style={{ color: 'var(--accent)', fontFamily: 'var(--font-mono)', fontSize: '0.7rem' }}>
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
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <h2 className="section-heading">How Callora works</h2>
          <p className="section-lead">
            One CLI extracts routes and DTO schemas across languages, outputting a single{' '}
            <code>callora.json</code> rendered by a unified studio UI.
          </p>

          <div className="cards-grid-3">
            <article className="card">
              <div className="card-head">
                <span className="card-step">01 / SCAN</span>
                <h3><Terminal size={16} />Static Code Analysis</h3>
              </div>
              <p>
                Reads Go AST (Gin, Echo, Fiber, Chi, <code>net/http</code>), Java Spring annotations,
                Express/NestJS decorators, and FastAPI/Flask routes without starting your server.
              </p>
              <div className="card-foot">callora detect</div>
            </article>

            <article className="card">
              <div className="card-head">
                <span className="card-step">02 / GENERATE</span>
                <h3><Layers size={16} />OpenAPI 3.0.3 + Assets</h3>
              </div>
              <p>
                Outputs <code>docs/callora.json</code> and <code>docs/docs.go</code> for Go, or writes
                the split UI (<code>index.html</code>, <code>styles.css</code>, <code>app.js</code>,{' '}
                <code>assets/logo.json</code>) to your static directory.
              </p>
              <div className="card-foot">callora init</div>
            </article>

            <article className="card">
              <div className="card-head">
                <span className="card-step">03 / TEST</span>
                <h3><Zap size={16} />Postman-Style Studio</h3>
              </div>
              <p>
                Filter endpoints by method, auto-generate mock JSON payloads from DTOs, interpolate{' '}
                <code>{'{{token}}'}</code> variables, test same-origin cookies, and export cURL.
              </p>
              <div className="card-foot">callora serve --port 8085</div>
            </article>
          </div>
        </div>
      </section>

      <section className="section section-muted">
        <div className="container">
          <h2 className="section-heading">Built for polyglot backends</h2>
          <p className="section-lead">
            Auto-detects your project stack on <code>callora init</code> or targets a framework explicitly.
          </p>

          <div className="cards-grid-4">
            <article className="card">
              <div className="card-head">
                <span className="card-step">GO</span>
                <h3>Gin, Echo, Fiber, Chi</h3>
              </div>
              <p>Parses route groups, middleware auth, struct tags, <code>swaggo</code> comments, and writes <code>docs/docs.go</code>.</p>
              <div className="card-foot">docs/callora.json</div>
            </article>

            <article className="card">
              <div className="card-head">
                <span className="card-step">JAVA / KOTLIN</span>
                <h3>Spring Boot</h3>
              </div>
              <p>Extracts <code>@RestController</code>, <code>@*Mapping</code>, DTO classes, Java records, and <code>application.yml</code>.</p>
              <div className="card-foot">static/callora/</div>
            </article>

            <article className="card">
              <div className="card-head">
                <span className="card-step">NODE.JS / TS</span>
                <h3>Express, Fastify, NestJS</h3>
              </div>
              <p>Scans NestJS decorators, Express/Fastify routers, and TypeScript DTO interfaces.</p>
              <div className="card-foot">public/callora/</div>
            </article>

            <article className="card">
              <div className="card-head">
                <span className="card-step">PYTHON</span>
                <h3>FastAPI &amp; Flask</h3>
              </div>
              <p>Scans <code>APIRouter</code>, Flask blueprints, and Pydantic <code>BaseModel</code> schemas.</p>
              <div className="card-foot">static/callora/</div>
            </article>
          </div>
        </div>
      </section>
    </>
  )
}
