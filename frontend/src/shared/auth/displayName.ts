import type { UserPublicDTO } from '@sopiskill/shared'
import { readPreviewAvatar, readPreviewName } from '../demo/previewProfile'

function emailPrefix(email: string): string {
  const index = email.indexOf('@')
  return index > 0 ? email.slice(0, index) : email
}

/**
 * Ưu tiên User.displayName từ API; fallback sang tên lưu cục bộ rồi phần trước @ của email.
 */
export function resolveUserDisplayName(user: UserPublicDTO | null): string {
  if (!user) return ''
  const apiName = user.displayName?.trim()
  if (apiName) return apiName
  if (typeof localStorage !== 'undefined') {
    const localName = readPreviewName(user.id)?.trim()
    if (localName) return localName
  }
  return emailPrefix(user.email)
}

export function resolveUserAvatar(user: UserPublicDTO | null): string {
  if (!user) return 'S'
  if (typeof localStorage !== 'undefined') {
    const saved = readPreviewAvatar(user.id)?.trim()
    if (saved) return saved
  }
  const name = resolveUserDisplayName(user)
  return (name[0] ?? 'S').toUpperCase()
}
