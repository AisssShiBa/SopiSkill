import { useState, type FormEvent } from 'react'
import type { UserPublicDTO } from '@sopiskill/shared'
import Icon, { type IconName } from '../../handoff/Icon'
import demo from '../../handoff/demo.json'
import { ApiError } from '../../shared/api/client'
import { resolveUserAvatar, resolveUserDisplayName } from '../../shared/auth/displayName'
import { BackLink, DemoNote } from '../../shared/ui/primitives'
import { CourseData } from '../courses/CourseData'
import { WeekChart } from '../courses/CoursePages'
import { useAuth } from '../auth/auth-context'
import { LearnerMemorySection } from '../tutor/LearnerMemorySection'
import { loadMeStats } from './api'

export function League() {
  return (
    <section className="profile-page preview-stack">
      <header className="preview-row">
        <div>
          <p className="eyebrow">Giải đấu tuần</p>
          <h1 className="page-title">Bảng xếp hạng</h1>
        </div>
        <a className="btn btn-secondary btn-sm" href="/">
          <Icon name="arrowLeft" size={16} /> Trang chủ
        </a>
      </header>
      <section className="card preview-stack">
        <div className="preview-chips">
          {['Đồng', 'Bạc', 'Vàng', 'Bạch kim', 'Ruby'].map((tier, index) => (
            <span className={'pill' + (index === 2 ? ' preview-selected' : '')} key={tier}>{tier}</span>
          ))}
        </div>
        <div className="preview-row">
          <h2>Hạng Vàng</h2>
          <span className="badge">Tuần này</span>
        </div>
        <ol className="preview-list">
          {demo.league.standings.map(item => (
            <li
              className={'preview-row league-row' + (item.isMe ? ' is-me' : '')}
              key={item.membershipId}
            >
              <div className="league-identity">
                <span className={'league-rank-badge' + (item.rank <= 3 ? ' is-top' : '')}>
                  {item.rank}
                </span>
                <strong>{item.displayName}{item.isMe ? ' (Bạn)' : ''}</strong>
              </div>
              <span className="pill">
                <Icon name="bolt" size={14} /> {item.weeklyXp} XP
              </span>
            </li>
          ))}
        </ol>
      </section>
      <DemoNote />
    </section>
  )
}

export function Profile({ user }: { user: UserPublicDTO | null }) {
  const displayName = resolveUserDisplayName(user)
  const avatar = resolveUserAvatar(user)

  return (
    <section className="profile-page preview-stack">
      <header className="card profile-header">
        <div className="profile-identity">
          <span className="profile-avatar" aria-hidden="true">{avatar}</span>
          <div>
            <p className="eyebrow">Hồ sơ học viên</p>
            <h1 className="page-title">{displayName}</h1>
            <p className="muted">{user?.email ?? ''}</p>
          </div>
        </div>
        <div className="preview-chips">
          <a className="btn btn-secondary btn-sm" href="/league">
            <Icon name="trophy" size={16} /> Bảng xếp hạng
          </a>
          <a className="btn btn-light btn-sm" href="/settings">
            <Icon name="settings" size={16} /> Cài đặt
          </a>
        </div>
      </header>

      <CourseData id={user?.id ?? 'me-stats'} load={loadMeStats}>
        {stats => {
          const tiles: Array<{ icon: IconName; value: string | number; label: string }> = [
            { icon: 'flame', value: stats.streakDays, label: 'Chuỗi ngày học' },
            { icon: 'bolt', value: stats.totalXp.toLocaleString('vi-VN'), label: 'Tổng XP' },
            { icon: 'checkCircle', value: `${stats.accuracyPercent}%`, label: 'Độ chính xác' },
            { icon: 'trophy', value: `${stats.milestonesEarned}/${stats.milestonesTotal}`, label: 'Cột mốc' },
          ]
          return (
            <>
              <div className="profile-stats-grid">
                {tiles.map(tile => (
                  <div className="profile-stat-tile" key={tile.label}>
                    <span className="profile-stat-icon" aria-hidden="true">
                      <Icon name={tile.icon} size={18} />
                    </span>
                    <strong className="profile-stat-value">{tile.value}</strong>
                    <span className="profile-stat-label">{tile.label}</span>
                  </div>
                ))}
              </div>
              <section className="card preview-stack">
                <div className="preview-row">
                  <h2>Biểu đồ 7 ngày qua</h2>
                  <span className="pill">
                    {stats.weekActivity.reduce((s, d) => s + d.xpEarned, 0).toLocaleString('vi-VN')} XP tuần này
                  </span>
                </div>
                <WeekChart days={stats.weekActivity} />
              </section>
              <section className="card preview-stack">
                <div className="preview-row">
                  <h2>Mục tiêu &amp; Cột mốc</h2>
                  <span className="pill">{stats.milestonesEarned}/{stats.milestonesTotal} đã đạt</span>
                </div>
                {stats.milestones.length > 0 ? (
                  <div className="milestones-grid">
                    {stats.milestones.map(item => (
                      <div
                        className={'milestone-card ' + (item.earned ? 'is-earned' : 'is-locked')}
                        key={item.id}
                      >
                        <span className="milestone-icon" aria-hidden="true">
                          <Icon name={item.earned ? 'trophy' : 'sparkle'} size={18} />
                        </span>
                        <div>
                          <div className="milestone-title">{item.title}</div>
                          <div className="milestone-desc">
                            {item.earned ? 'Đã hoàn thành' : 'Chưa mở khóa'}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted">Chưa có cột mốc nào. Hãy hoàn thành bài học và câu hỏi kiểm tra để mở khóa.</p>
                )}
              </section>
            </>
          )
        }}
      </CourseData>
    </section>
  )
}

export function Settings({
  dark,
  toggleTheme,
  openAvatar,
}: {
  dark: boolean
  toggleTheme: () => void
  openAvatar: () => void
}) {
  const auth = useAuth()
  const [name, setName] = useState(() => resolveUserDisplayName(auth.user))
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const avatar = resolveUserAvatar(auth.user)

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || saving) return
    setSaving(true)
    setSaved(false)
    setError('')
    try {
      const updated = await auth.updateDisplayName(trimmed)
      setName(resolveUserDisplayName(updated))
      setSaved(true)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Chưa lưu được tên hiển thị. Vui lòng thử lại.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="preview-form-page preview-stack">
      <BackLink href="/profile" label="Hồ sơ" />
      <header>
        <p className="eyebrow">Tài khoản &amp; Hiển thị</p>
        <h1 className="page-title">Hồ sơ &amp; Cài đặt</h1>
      </header>
      <form className="card preview-stack" onSubmit={event => { void handleSave(event) }}>
        <div className="preview-row">
          <div className="profile-identity">
            <span className="profile-avatar settings-avatar" aria-hidden="true">{avatar}</span>
            <div>
              <strong>Ảnh đại diện</strong>
              <p className="caption muted">Hiển thị trên thanh bên và trang hồ sơ</p>
            </div>
          </div>
          <button className="btn btn-secondary btn-sm" type="button" onClick={openAvatar}>
            Đổi ảnh đại diện
          </button>
        </div>
        <label className="field">
          Email
          <input className="input" value={auth.user?.email ?? ''} readOnly />
        </label>
        <label className="field">
          Tên hiển thị
          <input
            className="input"
            value={name}
            required
            maxLength={80}
            disabled={saving}
            onChange={event => {
              setName(event.target.value)
              setSaved(false)
              setError('')
            }}
          />
        </label>
        {error && <p className="card card-wrong" role="alert">{error}</p>}
        <div className="preview-chips">
          <button className="btn btn-light" type="submit" disabled={saving || !name.trim()}>
            {saving ? 'Đang lưu…' : 'Lưu thay đổi'}
          </button>
          {saved && <span className="badge badge-success" role="status">Đã cập nhật tên hiển thị</span>}
        </div>
      </form>
      <LearnerMemorySection />
      <section className="card preview-row">
        <div>
          <h2>Giao diện</h2>
          <p className="caption muted">
            Đang dùng {dark ? 'chế độ tối' : 'chế độ sáng'}
          </p>
        </div>
        <button className="btn btn-secondary btn-sm" type="button" onClick={toggleTheme}>
          <Icon name={dark ? 'sun' : 'moon'} size={16} />
          {dark ? 'Chế độ sáng' : 'Chế độ tối'}
        </button>
      </section>
      <section className="card preview-row">
        <div>
          <strong>Phiên đăng nhập</strong>
          <p className="caption muted">Đăng xuất khỏi thiết bị này</p>
        </div>
        <button className="btn btn-secondary btn-sm" type="button" onClick={() => void auth.logout()}>
          <Icon name="logout" size={16} /> Đăng xuất
        </button>
      </section>
    </section>
  )
}
