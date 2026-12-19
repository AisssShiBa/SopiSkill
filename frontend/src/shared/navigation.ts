export function navigateTo(path: string, { replace = false } = {}) {
  if (window.location.pathname !== path) {
    if (replace) window.history.replaceState({}, '', path)
    else window.history.pushState({}, '', path)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }
}
