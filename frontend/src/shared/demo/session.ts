const themeKey = 'sopiskill.theme'

export function readTheme(): 'light' | 'dark' {
  return localStorage.getItem(themeKey) === 'dark' ? 'dark' : 'light'
}

export function applyTheme(theme: 'light' | 'dark') {
  document.documentElement.dataset.theme = theme
  localStorage.setItem(themeKey, theme)
}
