import { useEffect, useState, type ReactNode } from 'react'
import type { UserPublicDTO } from '@sopiskill/shared'
import Icon, { type IconName } from '../handoff/Icon'
import { useAuth } from '../features/auth/auth-context'
import {
  loadMeStats,
  loadNotifications,
  NOTIFICATIONS_UPDATED_EVENT,
  type MeStatsDTO,
} from '../features/profile/api'
import { submitQuestionAttempt } from '../features/learning/api'
import {
  listOfflineQuizQueue,
  OFFLINE_QUEUE_UPDATED_EVENT,
  syncOfflineQuizQueue,
} from '../shared/offline/quizOfflineQueue'
import { resolveUserAvatar, resolveUserDisplayName } from '../shared/auth/displayName'
import { Brand } from '../shared/ui/primitives'

export type Overlay = 'tutor' | 'globalTutor' | 'glossary' | 'notifications' | 'avatar'

const navigation: { href: string; label: string; compact: string; icon: IconName }[] = [
  { href: '/', label: 'Trang chủ', compact: 'Trang chủ', icon: 'home' },
  { href: '/new', label: 'Khóa học mới', compact: 'Tạo khóa', icon: 'plus' },
  { href: '/sources', label: 'Tài liệu', compact: 'Tài liệu', icon: 'file' },
  { href: '/review', label: 'Ôn tập', compact: 'Ôn tập', icon: 'sparkle' },
  { href: '/profile', label: 'Hồ sơ', compact: 'Hồ sơ', icon: 'person' },
]

export function AppFrame({ children, pathname, focused, dark, toggleTheme, open, user }: {
  children: ReactNode
  pathname: string
  focused: boolean
  dark: boolean
  toggleTheme: () => void
  open: (overlay: Overlay) => void
  user: UserPublicDTO | null
}) {
  const auth = useAuth()
  const [stats, setStats] = useState<MeStatsDTO | null>(null)
  const [unreadCount, setUnreadCount] = useState(0)
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false)
  const [pendingQueueCount, setPendingQueueCount] = useState(0)

  useEffect(() => {
    let cancelled = false
    const refreshQueue = () => {
      listOfflineQuizQueue()
        .then(items => {
          if (!cancelled) {
            setPendingQueueCount(items.filter(item => item.status === 'pending' || item.status === 'syncing').length)
          }
        })
        .catch(() => {})
    }
    const handleOnline = () => {
      setOffline(false)
      void syncOfflineQuizQueue(submitQuestionAttempt).finally(refreshQueue)
    }
    const handleOffline = () => {
      setOffline(true)
      refreshQueue()
    }
    refreshQueue()
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    window.addEventListener(OFFLINE_QUEUE_UPDATED_EVENT, refreshQueue)
    return () => {
      cancelled = true
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener(OFFLINE_QUEUE_UPDATED_EVENT, refreshQueue)
    }
  }, [])

  useEffect(() => {
    if (!user) return
    let cancelled = false

    const refreshSidebarData = () => {
      loadMeStats()
        .then(data => { if (!cancelled) setStats(data) })
        .catch(() => { /* Graceful fallback when /me/stats is unavailable. */ })
      loadNotifications(1)
        .then(inbox => { if (!cancelled) setUnreadCount(inbox.unreadCount) })
        .catch(() => { /* Graceful fallback when /notifications is unavailable. */ })
    }

    refreshSidebarData()
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, refreshSidebarData)
    return () => {
      cancelled = true
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, refreshSidebarData)
    }
  }, [user, pathname])

  const active = (href: string) => pathname === href || (href !== '/' && pathname.startsWith(href + '/'))
  const navLinks = (compact = false) => navigation.map(item =>
    <a key={item.href} className={(compact ? 'tab-cell' : 'nav-row') + (active(item.href) ? ' is-active' : '')} href={item.href} aria-current={active(item.href) ? 'page' : undefined}><span className={compact ? 'tab-glyph' : 'nav-glyph'}><Icon name={item.icon} /></span>{compact ? item.compact : item.label}</a>,
  )
  const displayName = resolveUserDisplayName(user)
  const avatar = resolveUserAvatar(user)
  return <div className={'app-shell' + (focused ? ' is-focus' : '')}>
    <a className="skip-link" href="#main-content">Bỏ qua tới nội dung chính</a>
    {!focused && <aside className="side-nav">
      <Brand />
      <nav className="side-nav-group" aria-label="Điều hướng chính">{navLinks()}
        <button type="button" className="nav-row" onClick={() => open('globalTutor')}><span className="nav-glyph"><Icon name="chat" /></span>Hỏi Sopi</button>
        <button type="button" className="nav-row" onClick={() => open('notifications')}>
          <span className="nav-glyph"><Icon name="bell" /></span>
          Thông báo
          {unreadCount > 0 && <span className="preview-unread">{unreadCount}</span>}
        </button>
      </nav>
      <div className="nav-spacer" />
      <div className="side-nav-footer">
        <div className="card preview-side-user">
          <a href="/profile" className="preview-user-name"><span>{avatar}</span>{displayName}</a>
          {stats ? (
            <div className="preview-chips">
              <span className="pill"><Icon name="flame" size={15} /> {stats.streakDays} ngày</span>
              <span className="pill"><Icon name="bolt" size={15} /> {stats.totalXp} XP</span>
            </div>
          ) : (
            <span className="caption muted">Hồ sơ học tập</span>
          )}
        </div>
        <button type="button" className="nav-row" onClick={toggleTheme}><span className="nav-glyph"><Icon name={dark ? 'sun' : 'moon'} /></span>{dark ? 'Chế độ sáng' : 'Chế độ tối'}</button>
        <a className={'nav-row' + (active('/settings') ? ' is-active' : '')} href="/settings" aria-current={active('/settings') ? 'page' : undefined}><span className="nav-glyph"><Icon name="settings" /></span>Cài đặt</a>
        <button type="button" className="nav-row" onClick={() => { void auth.logout() }}><span className="nav-glyph"><Icon name="logout" /></span>Đăng xuất</button>
      </div>
    </aside>}
    <main id="main-content" className="app-content" tabIndex={-1}>
      {(offline || pendingQueueCount > 0) && (
        <div className="offline-banner" role="status" data-testid="pwa-offline-banner">
          <span>
            {offline
              ? `Đang ở chế độ ngoại tuyến${pendingQueueCount > 0 ? ` · ${pendingQueueCount} câu Quiz chờ đồng bộ` : ' · Bài học đã mở vẫn đọc được'}`
              : `${pendingQueueCount} câu Quiz trong hàng đợi offline sẵn sàng đồng bộ`}
          </span>
          {!offline && pendingQueueCount > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => { void syncOfflineQuizQueue(submitQuestionAttempt) }}
            >
              Đồng bộ ngay
            </button>
          )}
        </div>
      )}
      {children}
    </main>
    {!focused && <nav className="tabbar" aria-label="Điều hướng mobile"><div className="tabbar-inner">{navLinks(true)}</div></nav>}
  </div>
}
