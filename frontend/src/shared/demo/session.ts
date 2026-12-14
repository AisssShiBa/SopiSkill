const sessionKey = 'sopiskill.preview.session'
const themeKey = 'sopiskill.theme'

export function hasDemoSession() {
  return sessionStorage.getItem(sessionKey) === 'active'
}

export function startDemoSession() {
  sessionStorage.setItem(sessionKey, 'active')
}

export function endDemoSession() {
  sessionStorage.removeItem(sessionKey)
}

export function readTheme(): 'light' | 'dark' {
  return localStorage.getItem(themeKey) === 'dark' ? 'dark' : 'light'
}

export function applyTheme(theme: 'light' | 'dark') {
  document.documentElement.dataset.theme = theme
  localStorage.setItem(themeKey, theme)
}
