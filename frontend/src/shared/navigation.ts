export function navigateTo(path: string, { replace = false } = {}) {
  const current = window.location.pathname + window.location.search
  if (current !== path) {
    if (replace) window.history.replaceState({}, '', path)
    else window.history.pushState({}, '', path)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }
}
