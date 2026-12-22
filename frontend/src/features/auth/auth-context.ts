import { createContext, useContext } from 'react'
import type { AuthCredentials, UserPublicDTO } from '@sopiskill/shared'

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous'

export type AuthContextValue = {
  status: AuthStatus
  user: UserPublicDTO | null
  login: (credentials: AuthCredentials) => Promise<void>
  register: (credentials: AuthCredentials) => Promise<void>
  logout: () => Promise<void>
  updateDisplayName: (displayName: string) => Promise<UserPublicDTO>
  rememberRequestedPath: (path: string) => void
  consumeRequestedPath: () => string
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
