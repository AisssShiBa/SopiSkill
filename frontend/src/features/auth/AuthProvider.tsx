import { setOfflineOwner } from '../../shared/offline/offlineDb'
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
        setOfflineOwner(currentUser.id)
        setUser(currentUser)
        setStatus('authenticated')
      } catch {
        clearAccessToken()
        if (!active) return
        setOfflineOwner(null)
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
      const currentUser = await getMe()
      setOfflineOwner(currentUser.id)
      setUser(currentUser)
      setStatus('authenticated')
    },
    async register(credentials) {
      await apiRegister(credentials)
      await apiLogin(credentials)
      clearLegacyPreviewProfile()
      clearLegacySessionPreview()
      const currentUser = await getMe()
      setOfflineOwner(currentUser.id)
      requestedPath.current = '/onboarding'
      setUser(currentUser)
      setStatus('authenticated')
    },
    async logout() {
      const sessionCsrf = csrfToken()
      try {
        await apiLogout()
      } catch {
        // Prevent automatic refresh after offline logout. A newer login may have replaced the cookie.
        if (sessionCsrf && csrfToken() === sessionCsrf) {
          document.cookie = 'csrf_token=; Max-Age=0; Path=/; SameSite=Lax'
        }
      } finally {
        clearLegacyPreviewProfile()
        clearLegacySessionPreview()
        clearAccessToken()
        setOfflineOwner(null)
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
