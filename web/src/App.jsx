import { useEffect, useState } from 'react'
import Navbar from './components/Navbar'
import BrandLogo from './components/BrandLogo'
import LandingPage from './pages/LandingPage'
import DocsPage from './pages/DocsPage'
import {
  buildRouteUrl,
  consumePendingRedirect,
  getRouteFromLocation,
} from './utils/routing'

consumePendingRedirect()

function resolveInitialTheme() {
  const saved = localStorage.getItem('callora_web_theme')
  if (saved === 'dark' || saved === 'light') return saved
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export default function App() {
  const [route, setRoute] = useState(getRouteFromLocation)
  const [theme, setTheme] = useState(resolveInitialTheme)

  useEffect(() => {
    const saved = localStorage.getItem('callora_web_theme')
    const meta = document.querySelector('meta[name="color-scheme"]')
    if (saved === 'dark' || saved === 'light') {
      document.documentElement.setAttribute('data-theme', saved)
      if (meta) meta.content = saved
    } else {
      document.documentElement.removeAttribute('data-theme')
      if (meta) meta.content = 'light dark'
    }
  }, [])

  useEffect(() => {
    const handlePopState = () => {
      setRoute(getRouteFromLocation())
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    localStorage.setItem('callora_web_theme', next)
    document.documentElement.setAttribute('data-theme', next)
    const meta = document.querySelector('meta[name="color-scheme"]')
    if (meta) meta.content = next
  }

  const navigate = (nextPage, section) => {
    const targetSection = section || 'install'
    const nextUrl = buildRouteUrl(nextPage, nextPage === 'docs' ? targetSection : undefined)
    if (window.location.pathname !== nextUrl || window.location.hash || window.location.search) {
      window.history.pushState(null, '', nextUrl)
    }
    setRoute({ page: nextPage, section: targetSection })
    if (nextPage !== 'docs') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const syncDocsSectionUrl = (sectionId) => {
    const nextUrl = buildRouteUrl('docs', sectionId)
    if (window.location.pathname !== nextUrl) {
      window.history.replaceState(null, '', nextUrl)
    }
  }

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <Navbar
        page={route.page}
        onNavigate={navigate}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <main id="main-content" tabIndex={-1} style={{ flex: 1 }}>
        {route.page === 'landing' ? (
          <LandingPage onNavigate={navigate} />
        ) : (
          <DocsPage initialSection={route.section} onSectionSelect={syncDocsSectionUrl} />
        )}
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <div className="footer-brand">
            <BrandLogo size={20} />
            <span>
              Callora — Clean API Studio &amp; Multi-Framework OpenAPI CLI{' '}
              <span className="footer-byline">
                · A product of{' '}
                <a href="https://github.com/Tectriad" target="_blank" rel="noreferrer">
                  Tectriad
                </a>
              </span>
            </span>
          </div>
          <div className="footer-links">
            <button type="button" className="footer-link-btn" onClick={() => navigate('landing')}>
              Overview
            </button>
            <button type="button" className="footer-link-btn" onClick={() => navigate('docs', 'install')}>
              Install &amp; Docs
            </button>
            <button type="button" className="footer-link-btn" onClick={() => navigate('docs', 'cli-reference')}>
              CLI Reference
            </button>
            <a
              className="footer-link-btn"
              href="https://github.com/Tectriad/callora"
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}
