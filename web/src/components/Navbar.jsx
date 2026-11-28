import { BookOpen, ExternalLink, Moon, Sun, Terminal } from 'lucide-react'
import LottieLogo from './LottieLogo'

export default function Navbar({ page, onNavigate, theme, onToggleTheme }) {
  return (
    <header className="topbar">
      <div className="container topbar-inner">
        <button
          type="button"
          className="brand-btn"
          onClick={() => onNavigate('landing')}
        >
          <span className="brand-logo-box">
            <LottieLogo size={28} />
          </span>
          <span className="brand-wordmark">
            Callora
            <span className="brand-tag">OpenAPI Studio</span>
          </span>
        </button>

        <nav className="topbar-nav" aria-label="Primary">
          <button
            type="button"
            className={`nav-link-btn ${page === 'landing' ? 'active' : ''}`}
            onClick={() => onNavigate('landing')}
          >
            Overview
          </button>
          <button
            type="button"
            className={`nav-link-btn ${page === 'docs' ? 'active' : ''}`}
            onClick={() => onNavigate('docs', 'install')}
          >
            <BookOpen size={15} />
            Install &amp; Docs
          </button>
          <button
            type="button"
            className="nav-link-btn"
            onClick={() => onNavigate('docs', 'cli-reference')}
          >
            <Terminal size={15} />
            CLI Reference
          </button>
        </nav>

        <div className="topbar-actions">
          <button
            type="button"
            className="topbar-pill"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
          <a
            className="topbar-pill"
            href="https://github.com/rajarathinam-MurugesaPandiyan/callora"
            target="_blank"
            rel="noreferrer"
          >
            <span>GitHub</span>
            <ExternalLink size={13} />
          </a>
        </div>
      </div>
    </header>
  )
}
