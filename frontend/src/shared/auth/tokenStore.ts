let accessToken: string | null = null
let expiresAt = 0

export function getAccessToken() {
  return accessToken && expiresAt > Date.now() ? accessToken : null
}

export function setAccessToken(token: string, expiresIn: number) {
  accessToken = token
  expiresAt = Date.now() + expiresIn * 1000
}

export function clearAccessToken() {
  accessToken = null
  expiresAt = 0
}
