import { useState, type FormEvent } from 'react'
import type { UserPublicDTO } from '@sopiskill/shared'
import demo from '../../handoff/demo.json'
import { ApiError } from '../../shared/api/client'
import { resolveUserAvatar, resolveUserDisplayName } from '../../shared/auth/displayName'
import { DemoNote } from '../../shared/ui/primitives'
import { CourseData } from '../courses/CourseData'
import { WeekChart } from '../courses/CoursePages'
import { useAuth } from '../auth/auth-context'
import { LearnerMemorySection } from '../tutor/LearnerMemorySection'
import { loadMeStats } from './api'

export function League() {
  return (
    <section className="preview-stack">
      <header className="preview-row">
        <div>
          <p className="eyebrow">Giải đấu tuần</p>
          <h1>Bảng xếp hạng</h1>
        </div>
        <a className="btn btn-secondary" href="/">Trang chủ</a>
      </header>
      <section className="card preview-stack">
        <div className="preview-chips">
          {['Đồng', 'Bạc', 'Vàng', 'Bạch kim', 'Ruby'].map((tier, index) => (
            <span className={'pill' + (index === 2 ? ' preview-selected' : '')} key={tier}>{tier}</span>
          ))}
        </div>
        <h2>Hạng Vàng</h2>
        <ol className="preview-list">
          {demo.league.standings.map(item => (
            <li className={'preview-row preview-ranking' + (item.isMe ? ' preview-selected' : '')} key={item.membershipId}>
              <strong>{item.rank}. {item.displayName}{item.isMe ? ' (Bạn)' : ''}</strong>
              <span>{item.weeklyXp} XP</span>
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
      <header className="profile-header">
        <div className="profile-identity">
          <span className="profile-avatar">{avatar}</span>
          <div>
            <p className="eyebrow">Xin chào, {displayName}</p>
            <h1>{displayName}</h1>
            <p className="muted">{user?.email ?? ''}</p>
          </div>
        </div>
        <a className="btn btn-secondary" href="/settings">Cài đặt</a>
      </header>

      <CourseData id={user?.id ?? 'me-stats'} load={loadMeStats}>
        {stats => {
          const tiles: Array<[string | number, string]> = [
            [stats.streakDays, 'Chuỗi ngày học'],
            [stats.totalXp.toLocaleString('vi-VN'), 'Tổng XP'],
            [`${stats.accuracyPercent}%`, 'Độ chính xác'],
            [`${stats.milestonesEarned}/${stats.milestonesTotal}`, 'Cột mốc'],
          ]
          const earnedMilestones = stats.milestones.filter(item => item.earned)
          return (
            <>
              <div className="profile-stats-grid">
                {tiles.map(([value, label]) => (
                  <div className="profile-stat-tile" key={label}>
                    <strong className="profile-stat-value">{value}</strong>
                    <span className="profile-stat-label">{label}</span>
                  </div>
                ))}
              </div>
              <section className="card preview-stack">
                <h2>Biểu đồ 7 ngày qua</h2>
                <WeekChart days={stats.weekActivity} />
              </section>
              <section className="card preview-stack">
                <h2>Mục tiêu &amp; Cột mốc</h2>
                {earnedMilestones.length > 0 ? (
                  earnedMilestones.map(item => <p key={item.id}>{item.title}</p>)
                ) : (
                  <p className="muted">Chưa có cột mốc nào. Hãy hoàn thành bài học và câu hỏi kiểm tra để mở khóa.</p>
                )}
              </section>
            </>
          )
        }}
      </CourseData>
      <a href="/league" className="btn btn-secondary">Xem bảng xếp hạng</a>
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
      <header>
        <p className="eyebrow">Tài khoản &amp; Hiển thị</p>
        <h1>Hồ sơ &amp; Cài đặt</h1>
      </header>
      <form className="card preview-stack" onSubmit={event => { void handleSave(event) }}>
        <button className="btn btn-secondary" type="button" onClick={openAvatar}>
          Đổi ảnh đại diện
        </button>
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
        <button className="btn btn-light" type="submit" disabled={saving || !name.trim()}>
          {saving ? 'Đang lưu…' : 'Lưu thay đổi'}
        </button>
        {saved && <p role="status">Đã cập nhật tên hiển thị.</p>}
      </form>
      <LearnerMemorySection />
      <section className="card preview-stack">
        <h2>Giao diện</h2>
        <button className="btn btn-secondary" type="button" onClick={toggleTheme}>
          {dark ? 'Dùng chế độ sáng' : 'Dùng chế độ tối'}
        </button>
      </section>
      <button className="btn btn-secondary" type="button" onClick={() => void auth.logout()}>
        Đăng xuất
      </button>
    </section>
  )
}
