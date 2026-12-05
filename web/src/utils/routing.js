const DOCS_ROUTE_RE = /\/docs(?:\/([^/]+))?\/?$/
const INDEX_HTML_RE = /\/index\.html$/

function computeBasePrefix() {
  const path = window.location.pathname
    .replace(INDEX_HTML_RE, '')
    .replace(DOCS_ROUTE_RE, '')
    .replace(/\/+$/, '')
  return path
}

export const BASE_PREFIX = computeBasePrefix()

export function consumePendingRedirect() {
  const params = new URLSearchParams(window.location.search)
  const redirectRoute = params.get('p')
  if (!redirectRoute) return

  const cleanSub = redirectRoute.startsWith('/') ? redirectRoute : `/${redirectRoute}`
  window.history.replaceState(null, '', `${BASE_PREFIX}${cleanSub}`)
}

export function getRouteFromLocation() {
  // Support legacy #docs/... links gracefully by normalizing without '#'
  if (window.location.hash.startsWith('#docs')) {
    const raw = window.location.hash.slice(1)
    const parts = raw.split('/').filter(Boolean)
    const section = parts[1] || 'install'
    window.history.replaceState(null, '', buildRouteUrl('docs', section))
    return { page: 'docs', section }
  }

  const rel = window.location.pathname.slice(BASE_PREFIX.length)
  const match = rel.match(/^\/docs(?:\/([^/]+))?\/?$/)
  if (match) {
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }
    return { page: 'docs', section: match[1] || 'install' }
  }
  if (window.location.hash === '#') {
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }
  return { page: 'landing', section: 'install' }
}

export function buildRouteUrl(page, section) {
  if (page === 'docs') {
    const suffix = section ? `/docs/${section}` : '/docs'
    return `${BASE_PREFIX}${suffix}`
  }
  return BASE_PREFIX ? `${BASE_PREFIX}/` : '/'
}

export function resolveAssetUrl(relPath) {
  const clean = relPath.replace(/^\/+/, '')
  return `${BASE_PREFIX}/${clean}`
}
