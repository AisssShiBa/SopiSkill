import { useState } from 'react'
import Icon from '../../handoff/Icon'
import { CourseData } from '../courses/CourseData'
import { MASTERY_DISPLAY, POLICY_ACTION_LABELS } from './adaptiveDisplay'
import { loadReviewOverview, type ReviewSkillStatus } from './api'

type ReviewFilter = 'all' | ReviewSkillStatus

const FILTER_OPTIONS: { value: ReviewFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'needs_review', label: 'Cần ôn lại' },
  { value: 'learning', label: 'Đang học' },
  { value: 'insufficient_data', label: 'Chưa đủ dữ liệu' },
]

export function ReviewPage() {
  const [filter, setFilter] = useState<ReviewFilter>('all')

  return (
    <section className="preview-stack">
      <header className="preview-row">
        <div>
          <p className="eyebrow">Ôn tập thích ứng</p>
          <h1>Ôn tập chủ động</h1>
        </div>
        <a className="btn btn-secondary" href="/">Trang chủ</a>
      </header>

      <CourseData id="review-overview" load={loadReviewOverview}>
        {overview => {
          const needsReviewCount = overview.items.filter(item => item.status === 'needs_review').length
          const learningCount = overview.items.filter(item => item.status === 'learning').length
          const insufficientCount = overview.items.filter(item => item.status === 'insufficient_data').length
          const visibleItems = filter === 'all'
            ? overview.items
            : overview.items.filter(item => item.status === filter)

          if (overview.totalCourses === 0) {
            return (
              <section className="card preview-stack">
                <h2>Chưa có khóa học để ôn tập</h2>
                <p className="muted">Hãy tạo hoặc mở một khóa học và làm bài kiểm tra để Sopi theo dõi mức thành thạo từng kỹ năng.</p>
                <div>
                  <a className="btn btn-light" href="/new"><Icon name="plus" /> Tạo khóa học mới</a>
                </div>
              </section>
            )
          }

          if (overview.items.length === 0) {
            return (
              <section className="card card-correct preview-stack">
                <h2>
                  {overview.totalSkills > 0
                    ? `Bạn đã thành thạo ${overview.proficientCount}/${overview.totalSkills} kỹ năng!`
                    : 'Chưa có kỹ năng nào cần ôn tập'}
                </h2>
                <p className="muted">
                  {overview.totalSkills > 0
                    ? 'Tất cả kỹ năng hiện có đều đạt mức thành thạo. Bạn có thể tạo khóa học mới hoặc xem lại bài học bất kỳ.'
                    : 'Các khóa học hiện tại chưa có kỹ năng (KC) được cấu hình hoặc chưa duyệt đề cương.'}
                </p>
                <div className="preview-chips">
                  <a className="btn btn-light" href="/">Về danh sách khóa học</a>
                  <a className="btn btn-secondary" href="/new">Tạo khóa học mới</a>
                </div>
              </section>
            )
          }

          return (
            <div className="preview-stack">
              <div className="preview-metrics" aria-label="Tổng hợp kỹ năng cần ôn">
                <div className="card">
                  <strong>{needsReviewCount}</strong>
                  <span className="muted">Cần ôn lại</span>
                </div>
                <div className="card">
                  <strong>{learningCount}</strong>
                  <span className="muted">Đang học</span>
                </div>
                <div className="card">
                  <strong>{insufficientCount}</strong>
                  <span className="muted">Chưa đủ dữ liệu</span>
                </div>
              </div>

              <div className="preview-chips" role="tablist" aria-label="Lọc trạng thái kỹ năng">
                {FILTER_OPTIONS.map(option => {
                  const count = option.value === 'all'
                    ? overview.items.length
                    : overview.items.filter(item => item.status === option.value).length
                  const active = filter === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={'btn btn-sm ' + (active ? 'btn-light' : 'btn-secondary')}
                      onClick={() => setFilter(option.value)}
                    >
                      {option.label} ({count})
                    </button>
                  )
                })}
              </div>

              {visibleItems.length === 0 ? (
                <p className="card muted">Không có kỹ năng nào trong nhóm này.</p>
              ) : (
                <ul className="preview-list">
                  {visibleItems.map(item => {
                    const mastery = MASTERY_DISPLAY[item.status]
                    const targetHref = item.targetLessonId
                      ? `/lesson/${item.targetLessonId}`
                      : `/course/${item.courseId}`
                    const ctaLabel = item.targetLessonId
                      ? item.targetLessonPosition !== null
                        ? `Luyện Bài ${item.targetLessonPosition}`
                        : 'Mở bài luyện tập'
                      : 'Mở khóa học'

                    return (
                      <li
                        key={`${item.courseId}:${item.skillId}`}
                        className={'card preview-stack' + (item.recommendedAction ? ' preview-selected' : '')}
                      >
                        <div className="preview-row">
                          <div className="preview-stack">
                            <span className="caption muted">
                              <a href={`/course/${item.courseId}`}>{item.courseTitle}</a>
                            </span>
                            <h2>{item.skillKey} · {item.skillName}</h2>
                          </div>
                          <span className={mastery.badgeClass}>{mastery.label}</span>
                        </div>

                        {item.recommendedAction && (
                          <div className="preview-takeaway">
                            <strong>{POLICY_ACTION_LABELS[item.recommendedAction.action]}</strong>
                            {' · '}
                            <span className="pill">{item.recommendedAction.reasonCode}</span>
                            <p>{item.recommendedAction.message}</p>
                          </div>
                        )}

                        <div className="preview-row">
                          <span className="caption muted">
                            {item.targetLessonTitle
                              ? `Bài liên quan: ${item.targetLessonTitle}`
                              : 'Mở lộ trình khóa học để chọn bài học'}
                          </span>
                          <a className="btn btn-light btn-sm" href={targetHref}>
                            <Icon name="play" /> {ctaLabel}
                          </a>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )
        }}
      </CourseData>
    </section>
  )
}
