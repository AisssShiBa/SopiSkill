import { useEffect, useState } from 'react'
import type {
  CourseApprovalResultDTO,
  CourseDetailDTO,
  CourseStatus,
  CourseSummaryDTO,
  LearnerStateDTO,
  LessonSummaryDTO,
} from '@sopiskill/shared'
import Icon from '../../handoff/Icon'
import { useAuth } from '../auth/auth-context'
import { ApiError } from '../../shared/api/client'
import { resolveUserDisplayName } from '../../shared/auth/displayName'
import { navigateTo } from '../../shared/navigation'
import { deleteCourse, listCourses, loadCourse, retryGeneration } from './api'
import { AdaptiveRecommendationPanel } from '../learning/AdaptiveOverview'
import { loadCourseAdaptiveOverview, loadDueReviews } from '../learning/api'
import { loadMeStats, type WeekActivityDayDTO } from '../profile/api'
import { BackLink, Progress } from '../../shared/ui/primitives'
import { CourseReview } from './CourseReview'
import { CourseData } from './CourseData'
import { clearProposalCache } from './proposalStorage'

const statusLabels: Record<CourseStatus, string> = {
  draft: 'Bản nháp',
  awaiting_approval: 'Chờ duyệt',
  generating: 'Đang tạo',
  ready: 'Sẵn sàng',
  failed: 'Tạo thất bại',
  archived: 'Đã lưu trữ',
}

const WEEKDAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy']

function timeGreeting(date = new Date()): { weekday: string; greeting: string } {
  const hour = date.getHours()
  const greeting =
    hour < 12 ? 'Chào buổi sáng' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối'
  return { weekday: WEEKDAYS[date.getDay()] ?? '', greeting }
}

function ProgressRing({ percent, done = false }: { percent: number; done?: boolean }) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)))
  const radius = 22
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference * (1 - clamped / 100)
  return (
    <div className={'course-ring' + (done ? ' is-done' : '')} aria-hidden="true">
      <svg width="54" height="54" viewBox="0 0 54 54">
        <circle className="course-ring-track" cx="27" cy="27" r={radius} />
        {clamped > 0 && (
          <circle
            className="course-ring-fill"
            cx="27"
            cy="27"
            r={radius}
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        )}
      </svg>
      <span className="course-ring-label">{clamped}%</span>
    </div>
  )
}

export function WeekChart({ days }: { days: readonly WeekActivityDayDTO[] }) {
  if (days.length === 0) {
    return <p className="caption muted">Chưa có hoạt động học tập trong 7 ngày qua.</p>
  }
  const max = Math.max(1, ...days.map(day => day.xpEarned))
  return (
    <div className="week-chart-bars" aria-label="Hoạt động 7 ngày">
      {days.map(day => (
        <div
          className={
            'week-chart-col' +
            (day.isToday ? ' is-today' : '') +
            (day.xpEarned ? ' is-active' : '')
          }
          key={day.date}
        >
          <span className="week-chart-xp">{day.xpEarned || '–'}</span>
          <div className="week-chart-track">
            <div className="week-chart-fill" style={{ height: (day.xpEarned / max) * 100 + '%' }} />
          </div>
          <span className="week-chart-day">
            {day.dayOfWeek === 7 ? 'CN' : 'T' + (day.dayOfWeek + 1)}
          </span>
        </div>
      ))}
    </div>
  )
}

function CourseProgress({ skills }: Pick<LearnerStateDTO, 'skills'>) {
  if (!skills.length) return <p className="caption muted">Chưa có kỹ năng để tính tiến độ.</p>
  const mastered = skills.filter(skill => skill.status === 'proficient').length
  const percent = Math.round((mastered / skills.length) * 100)
  return (
    <div className="course-progress-row">
      <Progress value={percent} label="Tiến độ thành thạo kỹ năng" />
      <span className="course-progress-text">
        {mastered}/{skills.length} kỹ năng · {percent}%
      </span>
    </div>
  )
}

function formatCourseMeta(course: CourseSummaryDTO): string {
  const status = statusLabels[course.status]
  if (course.progress && course.progress.total > 0) {
    return `${course.progress.completed}/${course.progress.total} bài · ${status}`
  }
  return status
}

export function Home() {
  const [page, setPage] = useState(1)
  const [dueCount, setDueCount] = useState<number>(0)
  const auth = useAuth()
  const displayName = resolveUserDisplayName(auth.user)
  const { weekday, greeting } = timeGreeting()

  useEffect(() => {
    if (!auth.user) return
    let cancelled = false
    loadDueReviews(1, 1)
      .then(res => {
        if (!cancelled) setDueCount(res.meta.total)
      })
      .catch(() => {
        // Optional nudge badge on Home; ignore if review API is unavailable.
      })
    return () => {
      cancelled = true
    }
  }, [auth.user])

  return (
    <section className="preview-home">
      <header className="home-greeting">
        <p className="eyebrow">{weekday}</p>
        <h1 className="hero-title">
          {greeting}
          {displayName ? `, ${displayName}.` : '.'}
        </h1>
      </header>

      <CourseData id={page} load={listCourses}>
        {({ data, meta }) => {
          const spotlight =
            data.find(c => c.resumeLessonId) ??
            data.find(c => c.status === 'ready') ??
            data.find(c => c.status === 'awaiting_approval') ??
            data[0]
          const spotlightHref = spotlight
            ? spotlight.resumeLessonId
              ? `/lesson/${spotlight.resumeLessonId}`
              : `/course/${spotlight.id}`
            : '/new'
          const spotlightCta = !spotlight
            ? 'Tạo khóa học'
            : spotlight.resumeLessonId
              ? 'Tiếp tục'
              : spotlight.status === 'awaiting_approval'
                ? 'Duyệt đề cương'
                : 'Mở khóa học'

          return (
            <>
              <section className="hero-card" aria-label="Hành động học tập chính">
                <div className="hero-card-copy">
                  {spotlight ? (
                    <>
                      <p className="hero-kicker">{statusLabels[spotlight.status]}</p>
                      <p className="hero-step">
                        {spotlight.progress && spotlight.progress.total > 0
                          ? `${spotlight.progress.completed}/${spotlight.progress.total} bài · ${spotlight.progress.percent}%`
                          : 'Sẵn sàng để bắt đầu học'}
                      </p>
                      <h2 className="hero-lesson">{spotlight.title}</h2>
                    </>
                  ) : (
                    <>
                      <p className="hero-kicker">Lộ trình cá nhân hóa</p>
                      <p className="hero-step">Tạo từ chủ đề bất kỳ hoặc giáo trình của bạn</p>
                      <h2 className="hero-lesson">Bắt đầu khóa học đầu tiên</h2>
                    </>
                  )}
                </div>
                <a className="btn btn-light btn-lg" href={spotlightHref}>
                  {spotlightCta}
                </a>
              </section>

              {dueCount > 0 && (
                <a className="home-review-banner" href="/review">
                  <div className="home-review-copy">
                    <span className="pill">
                      <Icon name="sparkle" size={14} /> {dueCount} thẻ đến hạn ôn
                    </span>
                    <p className="muted">
                      Ôn lại ngay theo lịch FSRS-6 để củng cố trí nhớ và đóng các lỗi sai đang mở.
                    </p>
                  </div>
                  <span className="btn btn-secondary btn-sm">
                    Ôn ngay <Icon name="arrowRight" size={16} />
                  </span>
                </a>
              )}

              <CourseData id={auth.user?.id ?? 'home-stats'} load={loadMeStats}>
                {stats => {
                  const xpThisWeek = stats.weekActivity.reduce((sum, day) => sum + day.xpEarned, 0)
                  const hasWeekActivity = stats.weekActivity.some(day => day.xpEarned > 0)
                  return (
                    <section className="week-recap-card" aria-label="Nhịp học tuần này">
                      <div className="week-recap-head">
                        <div>
                          <p className="eyebrow">Nhịp học tuần này</p>
                          <p className="week-recap-stat">
                            {xpThisWeek.toLocaleString('vi-VN')} XP · {stats.accuracyPercent}% chính xác
                          </p>
                        </div>
                        <div className="week-recap-pills">
                          <span className="gamify-pill">
                            <Icon name="flame" size={15} /> <strong>{stats.streakDays}</strong> ngày
                          </span>
                          <span className="gamify-pill">
                            <Icon name="bolt" size={15} /> <strong>{stats.totalXp.toLocaleString('vi-VN')}</strong> XP
                          </span>
                        </div>
                      </div>
                      {hasWeekActivity && <WeekChart days={stats.weekActivity} />}
                      <div className="week-recap-foot">
                        <span className="pill">
                          Cột mốc: {stats.milestonesEarned}/{stats.milestonesTotal}
                        </span>
                        <div className="preview-chips">
                          <a className="link" href="/profile">Huy hiệu &amp; hồ sơ</a>
                          <a className="link" href="/league">Bảng xếp hạng</a>
                        </div>
                      </div>
                    </section>
                  )
                }}
              </CourseData>

              <header className="section-head">
                <h2 className="section-title">Khóa học của bạn</h2>
                <a className="link home-create-link" href="/new">
                  <Icon name="plus" size={16} /> Tạo mới
                </a>
              </header>

              {data.length ? (
                <div className="course-grid">
                  {data.map(course => {
                    const percent = course.progress?.percent ?? 0
                    const isDone = Boolean(course.progress && course.progress.total > 0 && percent >= 100)
                    return (
                      <article className="course-card" key={course.id}>
                        <ProgressRing percent={percent} done={isDone} />
                        <div className="course-card-body">
                          <a className="course-card-title" href={'/course/' + course.id}>
                            {course.title}
                          </a>
                          <span className="course-card-meta">{formatCourseMeta(course)}</span>
                          {course.resumeLessonId && (
                            <div className="course-card-actions">
                              <a
                                className="course-card-resume"
                                href={'/lesson/' + course.resumeLessonId}
                              >
                                <Icon name="play" size={13} /> Tiếp tục học
                              </a>
                            </div>
                          )}
                        </div>
                      </article>
                    )
                  })}
                </div>
              ) : (
                <div className="card preview-stack">
                  <p className="muted">
                    {page === 1 ? 'Bạn chưa có khóa học nào.' : 'Trang này chưa có khóa học.'}
                  </p>
                  {page === 1 && (
                    <div>
                      <a className="btn btn-light btn-sm" href="/new">
                        <Icon name="plus" size={16} /> Tạo khóa học mới
                      </a>
                    </div>
                  )}
                </div>
              )}

              {(meta.totalPages > 1 || page > 1) && (
                <nav className="preview-row home-pagination" aria-label="Phân trang khóa học">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={page === 1}
                    onClick={() => setPage(page - 1)}
                  >
                    Trang trước
                  </button>
                  <span className="caption muted">
                    Trang {page}
                    {meta.totalPages >= page && ' / ' + meta.totalPages}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={page >= meta.totalPages}
                    onClick={() => setPage(page + 1)}
                  >
                    Trang sau
                  </button>
                </nav>
              )}
            </>
          )
        }}
      </CourseData>
    </section>
  )
}

function CoursePathBody({
  initialCourse,
  initialLessons,
  jobId,
  approvalSnapshot,
  onApproved,
}: {
  initialCourse: CourseDetailDTO
  initialLessons: LessonSummaryDTO[]
  jobId: string | null
  approvalSnapshot: CourseApprovalResultDTO | null
  onApproved: (result: CourseApprovalResultDTO) => void
}) {
  const [liveData, setLiveData] = useState<{
    course: CourseDetailDTO
    lessons: LessonSummaryDTO[]
  } | null>(null)

  const course = liveData?.course ?? initialCourse
  const lessons = liveData?.lessons ?? initialLessons

  useEffect(() => {
    if (course.status !== 'generating') return
    let active = true
    let timer: ReturnType<typeof setTimeout>

    async function pollCourse() {
      try {
        const next = await loadCourse(course.id)
        if (!active) return
        setLiveData(next)
        if (next.course.status === 'ready') {
          clearProposalCache(course.id)
        } else if (next.course.status === 'generating') {
          timer = setTimeout(pollCourse, 3000)
        }
      } catch {
        if (active) {
          timer = setTimeout(pollCourse, 4000)
        }
      }
    }

    timer = setTimeout(pollCourse, 3000)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [course.id, course.status])

  const readyCount = Math.max(lessons.length, approvalSnapshot?.lessonProgress?.ready ?? 0)
  const totalExpected = Math.max(
    course.lessonCount,
    lessons.length,
    approvalSnapshot?.lessonProgress?.total ?? 0,
  )
  const rollingPercent =
    totalExpected > 0 ? Math.min(100, Math.round((readyCount / totalExpected) * 100)) : 0
  const firstLesson = lessons[0] ?? null
  const primaryLesson =
    lessons.find(l => l.id === course.resumeLessonId) ?? firstLesson
  const pendingSlots =
    course.status === 'generating' && totalExpected > lessons.length
      ? Array.from({ length: totalExpected - lessons.length }, (_, idx) => lessons.length + idx + 1)
      : []

  const remainingLessons = course.progress
    ? Math.max(0, course.progress.total - course.progress.completed)
    : null

  return (
    <>
      <header className="course-head">
        <div>
          <p className="eyebrow">{statusLabels[course.status]}</p>
          <h1 className="course-topic">{course.title}</h1>
          {course.description && (
            <p className="course-unit-blurb">
              {course.description.split(/\r?\n/)[0].split(' · ')[0]}
            </p>
          )}
          {course.progress && course.progress.total > 0 && (
            <div className="course-progress-row">
              <Progress value={course.progress.percent} label="Tiến độ khóa học" />
              <span className="course-progress-text">
                {course.progress.percent}% · còn {remainingLessons}/{course.progress.total}
              </span>
            </div>
          )}
        </div>
        {course.status !== 'awaiting_approval' && primaryLesson && (
          <a className="btn btn-light btn-lg course-resume" href={'/lesson/' + primaryLesson.id}>
            <Icon name="play" size={18} />{' '}
            {course.progress && course.progress.completed > 0 ? 'Tiếp tục' : 'Bắt đầu'}
          </a>
        )}
      </header>

      {course.status === 'awaiting_approval' ? (
        <CourseReview
          courseId={course.id}
          lessons={lessons}
          jobId={jobId}
          onApproved={onApproved}
        />
      ) : (
        <>
          {course.status === 'generating' && (
            <section className="card preview-stack" role="status" aria-live="polite">
              <div className="preview-row">
                <strong>Đang sinh chi tiết bài học (Lesson-1-First)</strong>
                {totalExpected > 0 && (
                  <span className="pill">
                    {readyCount}/{totalExpected} bài sẵn sàng
                  </span>
                )}
              </div>
              {totalExpected > 0 && (
                <Progress value={rollingPercent} label="Tiến độ sinh bài học" animated />
              )}
              <p className="muted">
                {firstLesson
                  ? 'Bài 1 đã sẵn sàng — bạn có thể bắt đầu học ngay trong lúc các bài sau tiếp tục được sinh.'
                  : 'Hệ thống đang chuẩn bị Bài 1 và tự động cập nhật ngay khi sẵn sàng.'}
              </p>
              <div className="preview-chips">
                {firstLesson && (
                  <a className="btn btn-light btn-sm" href={'/lesson/' + firstLesson.id}>
                    <Icon name="play" size={16} /> Học ngay Bài {firstLesson.position}
                  </a>
                )}
                {jobId && (
                  <a className="btn btn-secondary btn-sm" href={'/new/generating/' + jobId}>
                    Xem tiến độ chi tiết
                  </a>
                )}
              </div>
            </section>
          )}

          <section className="course-timeline" aria-label="Lộ trình bài học">
            <div className="course-unit">
              <p className="eyebrow course-unit-eyebrow">
                Lộ trình · {Math.max(course.lessonCount, lessons.length)} bài học
              </p>
              <h2 className="course-unit-title">Các bài học trong khóa</h2>

              {lessons.length > 0 || pendingSlots.length > 0 ? (
                <ol className="course-lessons">
                  {lessons.map(lesson => {
                    const isNext = primaryLesson?.id === lesson.id
                    return (
                      <li
                        className={'course-lesson' + (isNext ? ' is-next' : '')}
                        key={lesson.id}
                      >
                        <div className="course-rail" aria-hidden="true">
                          <span className="course-rail-node">
                            {isNext ? <Icon name="play" size={22} /> : lesson.position}
                          </span>
                        </div>
                        {isNext ? (
                          <div className="course-next-card">
                            <p className="course-next-eyebrow">
                              Học tiếp · Bài {lesson.position}
                            </p>
                            <h3 className="course-next-title">{lesson.title}</h3>
                            <a className="course-next-cta" href={'/lesson/' + lesson.id}>
                              <Icon name="play" size={16} /> Bắt đầu bài học
                            </a>
                          </div>
                        ) : (
                          <a className="course-lesson-row" href={'/lesson/' + lesson.id}>
                            <span className="course-lesson-title">{lesson.title}</span>
                            <span className="course-lesson-meta">Bài {lesson.position} · Sẵn sàng</span>
                          </a>
                        )}
                      </li>
                    )
                  })}
                  {pendingSlots.map(position => (
                    <li className="course-lesson is-pending" key={'pending-' + position}>
                      <div className="course-rail" aria-hidden="true">
                        <span className="course-rail-node">{position}</span>
                      </div>
                      <div className="course-lesson-row" aria-disabled="true">
                        <span className="course-lesson-title muted">
                          Bài {position} · Đang sinh nội dung…
                        </span>
                        <span className="course-lesson-meta">Tự động mở ngay khi hoàn tất</span>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="card muted">Khóa học này chưa có bài học.</p>
              )}
            </div>
          </section>

          <CourseData id={course.id} load={loadCourseAdaptiveOverview}>
            {overview => (
              <div className="preview-stack" style={{ marginTop: 'var(--space-3xl)' }}>
                {!course.progress && <CourseProgress skills={overview.learnerState.skills} />}
                <AdaptiveRecommendationPanel overview={overview} lessons={lessons} />
              </div>
            )}
          </CourseData>
        </>
      )}
    </>
  )
}

export function CoursePath({ courseId }: { courseId: string }) {
  const [revision, setRevision] = useState(0)
  const [approvalSnapshot, setApprovalSnapshot] = useState<CourseApprovalResultDTO | null>(null)
  const jobId = sessionStorage.getItem('sopiskill.generation.job.' + courseId)
  const [deleting, setDeleting] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [actionError, setActionError] = useState('')

  return (
    <article className="course-page preview-stack">
      <CourseData
        key={revision}
        id={courseId}
        load={loadCourse}
        missing="Không tìm thấy khóa học"
      >
        {({ course, lessons }) => {
          const canRetry = course.status === 'failed' || course.status === 'generating'
          return (
            <>
              <BackLink href="/" label="Khóa học của bạn" />
              <CoursePathBody
                key={`${course.id}-${revision}`}
                initialCourse={course}
                initialLessons={lessons}
                jobId={jobId}
                approvalSnapshot={approvalSnapshot}
                onApproved={result => {
                  setApprovalSnapshot(result)
                  setRevision(value => value + 1)
                }}
              />
              {actionError && (
                <p className="card card-wrong" role="alert">
                  {actionError}
                </p>
              )}
              <footer className="course-footer-bar">
                <p className="caption muted">
                  Nội dung khóa học được cá nhân hóa theo lộ trình kỹ năng và tài liệu của bạn.
                </p>
                <div className="preview-chips">
                  {canRetry && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={retrying}
                      onClick={async () => {
                        setRetrying(true)
                        setActionError('')
                        try {
                          const accepted = await retryGeneration(courseId)
                          sessionStorage.setItem(
                            'sopiskill.generation.job.' + courseId,
                            accepted.jobId,
                          )
                          navigateTo('/new/generating/' + encodeURIComponent(accepted.jobId))
                        } catch (error) {
                          setActionError(
                            error instanceof ApiError
                              ? error.message
                              : 'Chưa tạo lại được khóa học. Vui lòng thử lại.',
                          )
                          setRetrying(false)
                        }
                      }}
                    >
                      {retrying ? 'Đang tạo lại…' : 'Tạo lại khóa học'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={deleting}
                    onClick={async () => {
                      setDeleting(true)
                      setActionError('')
                      try {
                        await deleteCourse(courseId)
                        navigateTo('/')
                      } catch (error) {
                        setActionError(
                          error instanceof ApiError
                            ? error.message
                            : 'Chưa xóa được khóa học. Vui lòng thử lại.',
                        )
                        setDeleting(false)
                      }
                    }}
                  >
                    {deleting ? 'Đang xóa…' : 'Xóa khóa học'}
                  </button>
                </div>
              </footer>
            </>
          )
        }}
      </CourseData>
    </article>
  )
}
