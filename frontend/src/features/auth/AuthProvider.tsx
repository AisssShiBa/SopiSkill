import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  csrfToken,
  getMe,
  login as apiLogin,
  logout as apiLogout,
  refreshSession,
  register as apiRegister,
  updateMe as apiUpdateMe,
} from '../../shared/api/client'
import { clearAccessToken, getAccessToken } from '../../shared/auth/tokenStore'
import type { UserPublicDTO } from '@sopiskill/shared'
import { navigateTo } from '../../shared/navigation'
import { clearLegacyPreviewProfile, clearLegacySessionPreview } from '../../shared/demo/previewProfile'
import { AuthContext, type AuthContextValue, type AuthStatus } from './auth-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [user, setUser] = useState<UserPublicDTO | null>(null)
  const requestedPath = useRef('/')

  useEffect(() => {
    let active = true
    async function initialize() {
      try {
        if (!getAccessToken()) {
          if (!csrfToken()) {
            if (active) setStatus('anonymous')
            return
          }
          await refreshSession()
        }
        const currentUser = await getMe()
        if (!active) return
        setUser(currentUser)
        setStatus('authenticated')
      } catch {
        clearAccessToken()
        if (!active) return
        setUser(null)
        setStatus('anonymous')
      }
    }
    void initialize()
    return () => { active = false }
  }, [])

  const value = useMemo<AuthContextValue>(() => ({
    status,
    user,
    async login(credentials) {
      await apiLogin(credentials)
      clearLegacyPreviewProfile()
      clearLegacySessionPreview()
      setUser(await getMe())
      setStatus('authenticated')
    },
    async register(credentials) {
      await apiRegister(credentials)
      await apiLogin(credentials)
      clearLegacyPreviewProfile()
      clearLegacySessionPreview()
      setUser(await getMe())
      setStatus('authenticated')
    },
    async logout() {
      try {
        await apiLogout()
      } finally {
        clearLegacyPreviewProfile()
        clearLegacySessionPreview()
        clearAccessToken()
        setUser(null)
        setStatus('anonymous')
        requestedPath.current = '/'
        navigateTo('/login')
      }
    },
    async updateDisplayName(displayName) {
      const updated = await apiUpdateMe({ displayName })
      setUser(updated)
      return updated
    },
    rememberRequestedPath(path) {
      requestedPath.current = path
    },
    consumeRequestedPath() {
      const path = requestedPath.current
      requestedPath.current = '/'
      return path
    },
  }), [status, user])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
