import { useEffect, useState } from 'react'
import Navbar from './components/Navbar'
import LandingPage from './pages/LandingPage'
import DocsPage from './pages/DocsPage'

function resolveInitialTheme() {
  const saved = localStorage.getItem('callora_web_theme')
  if (saved === 'dark' || saved === 'light') return saved
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export default function App() {
  const [page, setPage] = useState(() => (window.location.hash.startsWith('#docs') ? 'docs' : 'landing'))
  const [docsSection, setDocsSection] = useState('install')
  const [theme, setTheme] = useState(resolveInitialTheme)

  useEffect(() => {
    const saved = localStorage.getItem('callora_web_theme')
    if (saved === 'dark' || saved === 'light') {
      document.documentElement.setAttribute('data-theme', saved)
    } else {
      document.documentElement.removeAttribute('data-theme')
    }
  }, [])

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    localStorage.setItem('callora_web_theme', next)
    document.documentElement.setAttribute('data-theme', next)
  }

  const navigate = (nextPage, section) => {
    setPage(nextPage)
    if (nextPage === 'docs') {
      setDocsSection(section || 'install')
      window.location.hash = section ? `docs/${section}` : 'docs'
    } else {
      window.location.hash = ''
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <Navbar
        page={page}
        onNavigate={navigate}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <main id="main-content" tabIndex={-1} style={{ flex: 1 }}>
        {page === 'landing' ? (
          <LandingPage onNavigate={navigate} />
        ) : (
          <DocsPage initialSection={docsSection} />
        )}
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <span>Callora — Clean API Studio &amp; Multi-Framework OpenAPI CLI</span>
          <span>Graphite + Teal · OpenAPI 3.0.3 &amp; Swagger 2.0</span>
        </div>
      </footer>
    </div>
  )
}
