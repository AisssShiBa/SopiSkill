import type { ReactNode } from 'react'
import demo from '../handoff/demo.json'
import Icon, { type IconName } from '../handoff/Icon'
import { Brand } from '../shared/ui/primitives'
import type { UserPublicDTO } from '@sopiskill/shared'
import { readPreviewAvatar, readPreviewName } from '../shared/demo/previewProfile'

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
  const active = (href: string) => pathname === href || (href !== '/' && pathname.startsWith(href + '/'))
  const navLinks = (compact = false) => navigation.map(item =>
    <a key={item.href} className={(compact ? 'tab-cell' : 'nav-row') + (active(item.href) ? ' is-active' : '')} href={item.href} aria-current={active(item.href) ? 'page' : undefined}><span className={compact ? 'tab-glyph' : 'nav-glyph'}><Icon name={item.icon} /></span>{compact ? item.compact : item.label}</a>,
  )
  const previewName = user ? readPreviewName(user.id) : null
  const previewAvatar = user ? readPreviewAvatar(user.id) : null
  return <div className={'app-shell' + (focused ? ' is-focus' : '')}>
    {!focused && <aside className="side-nav">
      <Brand />
      <nav className="side-nav-group" aria-label="Điều hướng chính">{navLinks()}
        <button className="nav-row" onClick={() => open('globalTutor')}><span className="nav-glyph"><Icon name="chat" /></span>Hỏi Sopi</button>
        <button className="nav-row" onClick={() => open('notifications')}><span className="nav-glyph"><Icon name="bell" /></span>Thông báo<span className="preview-unread">{demo.notificationInbox.unreadCount}</span></button>
      </nav>
      <nav className="side-nav-group" aria-label="Khóa học của bạn"><p className="side-nav-label">Khóa học của bạn</p>{demo.courses.items.map(course => {
        const href = '/course/' + course.id
        return <a key={course.id} className="nav-row preview-course-nav" href={href} aria-current={active(href) ? 'page' : undefined}><span className="preview-ring" style={{ background: 'conic-gradient(var(--ember) ' + course.progress.percent + '%, var(--linen) 0)' }} />{course.topic}</a>
      })}</nav>
      <div className="nav-spacer" />
      <div className="side-nav-footer"><div className="card preview-side-user"><a href="/profile" className="preview-user-name"><span>{previewAvatar ?? 'M'}</span>{previewName ?? user?.email ?? ''}</a><div className="preview-chips"><span className="pill"><Icon name="flame" size={15} /> {demo.meStats.streakDays} ngày</span><span className="pill"><Icon name="bolt" size={15} /> {demo.meStats.xp} XP</span></div></div>
        <button className="nav-row" onClick={toggleTheme}><span className="nav-glyph"><Icon name={dark ? 'sun' : 'moon'} /></span>{dark ? 'Chế độ sáng' : 'Chế độ tối'}</button><a className="nav-row" href="/settings"><span className="nav-glyph"><Icon name="settings" /></span>Cài đặt</a>
      </div>
    </aside>}
    <main className="app-content">{children}</main>
    {!focused && <nav className="tabbar" aria-label="Điều hướng mobile"><div className="tabbar-inner">{navLinks(true)}</div></nav>}
  </div>
}
