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
import { resolveUserDisplayName } from '../../shared/auth/displayName'
import { deleteCourse, retryGeneration } from './api'
import { AdaptiveRecommendationPanel } from '../learning/AdaptiveOverview'
import { loadCourseAdaptiveOverview } from '../learning/api'
import { loadMeStats, type WeekActivityDayDTO } from '../profile/api'
import { listCourses, loadCourse } from './api'
import { BackLink, Progress } from '../../shared/ui/primitives'
import { CourseReview } from './CourseReview'
import { CourseData } from './CourseData'
import { clearProposalCache } from './proposalStorage'

const statusLabels: Record<CourseStatus, string> = {
  draft: 'Bản nháp', awaiting_approval: 'Chờ duyệt', generating: 'Đang tạo',
  ready: 'Sẵn sàng', failed: 'Tạo thất bại', archived: 'Đã lưu trữ',
}

export function WeekChart({ days }: { days: readonly WeekActivityDayDTO[] }) {
  if (days.length === 0) {
    return <p className="caption muted">Chưa có hoạt động học tập trong 7 ngày qua.</p>
  }
  const max = Math.max(1, ...days.map(day => day.xpEarned))
  return <div className="week-chart-bars" aria-label="Hoạt động 7 ngày">
    {days.map(day => <div className={'week-chart-col' + (day.isToday ? ' is-today' : '') + (day.xpEarned ? ' is-active' : '')} key={day.date}>
      <span className="week-chart-xp">{day.xpEarned || '–'}</span><div className="week-chart-track"><div className="week-chart-fill" style={{ height: day.xpEarned / max * 100 + '%' }} /></div><span className="week-chart-day">{day.dayOfWeek === 7 ? 'CN' : 'T' + (day.dayOfWeek + 1)}</span>
    </div>)}
  </div>
}

function CourseProgress({ skills }: Pick<LearnerStateDTO, 'skills'>) {
  if (!skills.length) return <p className="caption muted">Chưa có kỹ năng để tính tiến độ.</p>
  const mastered = skills.filter(skill => skill.status === 'proficient').length
  const percent = Math.round(mastered / skills.length * 100)
  return <div className="preview-stack">
    <span>{mastered}/{skills.length} kỹ năng thành thạo · {percent}%</span>
    <Progress value={percent} label="Tiến độ thành thạo kỹ năng" />
  </div>
}

function CourseApiProgress({ progress }: Pick<CourseSummaryDTO, 'progress'>) {
  if (!progress) return <p className="caption muted">Mở khóa học để xem tiến độ.</p>
  if (progress.total === 0) return <p className="caption muted">Chưa có mục để tính tiến độ.</p>
  return <div className="preview-stack">
    <span>{progress.completed}/{progress.total} hoàn thành · {progress.percent}%</span>
    <Progress value={progress.percent} label="Tiến độ khóa học" />
  </div>
}

export function Home() {
  const [page, setPage] = useState(1)
  const auth = useAuth()
  const displayName = resolveUserDisplayName(auth.user)
  return <section className="preview-home preview-stack">
    <header className="section-head">
      <div>
        {displayName && <p className="eyebrow">Xin chào, {displayName}</p>}
        <h1>Khóa học của bạn</h1>
      </div>
      <a className="btn btn-light" href="/new"><Icon name="plus" /> Tạo khóa học</a></header>
    <CourseData id={page} load={listCourses}>{({ data, meta }) => <>
      {data.length ? <div className="course-grid">{data.map(course =>
        <article className="course-card" key={course.id}>
          <span className="course-card-meta">{statusLabels[course.status]}</span>
          <a className="course-card-title" href={'/course/' + course.id}>{course.title}</a>
          <CourseApiProgress progress={course.progress} />
          {course.resumeLessonId && (
            <div className="course-card-actions">
              <a className="btn btn-secondary btn-sm" href={'/lesson/' + course.resumeLessonId}>Tiếp tục học</a>
            </div>
          )}
        </article>)}</div> : <p className="card">{page === 1 ? 'Bạn chưa có khóa học nào.' : 'Trang này chưa có khóa học.'}</p>}
      {(meta.totalPages > 1 || page > 1) && <nav className="preview-row" aria-label="Phân trang khóa học">
        <button className="btn btn-secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Trang trước</button>
        <span>Trang {page}{meta.totalPages >= page && ' / ' + meta.totalPages}</span>
        <button className="btn btn-secondary" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)}>Trang sau</button>
      </nav>}
    </>}</CourseData>
    <details className="course-disclosure" open><summary>Hoạt động tuần này</summary>
      <CourseData id={auth.user?.id ?? 'home-stats'} load={loadMeStats}>
        {stats => {
          const xpThisWeek = stats.weekActivity.reduce((sum, day) => sum + day.xpEarned, 0)
          return (
            <div className="preview-stack">
              <WeekChart days={stats.weekActivity} />
              <p className="caption muted">
                {xpThisWeek.toLocaleString('vi-VN')} XP trong 7 ngày qua · Chuỗi {stats.streakDays} ngày
              </p>
            </div>
          )
        }}
      </CourseData>
    </details>
  </section>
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
  const rollingPercent = totalExpected > 0
    ? Math.min(100, Math.round((readyCount / totalExpected) * 100))
    : 0
  const firstLesson = lessons[0] ?? null
  const pendingSlots =
    course.status === 'generating' && totalExpected > lessons.length
      ? Array.from({ length: totalExpected - lessons.length }, (_, idx) => lessons.length + idx + 1)
      : []

  return (
    <>
      <header className="preview-stack">
        <p className="eyebrow">{statusLabels[course.status]}</p>
        <h1 className="course-topic">{course.title}</h1>
        {course.description && (
          <p className="course-copy">{course.description.split(/\r?\n/)[0].split(' · ')[0]}</p>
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
                  <span className="pill">{readyCount}/{totalExpected} bài sẵn sàng</span>
                )}
              </div>
              {totalExpected > 0 && (
                <Progress value={rollingPercent} label="Tiến độ sinh bài học" />
              )}
              <p className="muted">
                {firstLesson
                  ? 'Bài 1 đã sẵn sàng — bạn có thể bắt đầu học ngay trong lúc các bài sau tiếp tục được sinh.'
                  : 'Hệ thống đang chuẩn bị Bài 1 và tự động cập nhật ngay khi sẵn sàng.'}
              </p>
              <div className="preview-chips">
                {firstLesson && (
                  <a className="btn btn-light btn-sm" href={'/lesson/' + firstLesson.id}>
                    <Icon name="play" /> Học ngay Bài {firstLesson.position}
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

          {course.progress && (
            <div className="card preview-stack">
              <CourseApiProgress progress={course.progress} />
              {course.resumeLessonId && (
                <div>
                  <a className="btn btn-light btn-sm" href={'/lesson/' + course.resumeLessonId}>
                    <Icon name="play" /> {course.progress.completed > 0 ? 'Tiếp tục học' : 'Bắt đầu học'}
                  </a>
                </div>
              )}
            </div>
          )}

          <CourseData id={course.id} load={loadCourseAdaptiveOverview}>
            {overview => (
              <>
                {!course.progress && <CourseProgress skills={overview.learnerState.skills} />}
                <AdaptiveRecommendationPanel overview={overview} lessons={lessons} />
              </>
            )}
          </CourseData>

          <section className="preview-stack">
            <h2>Lộ trình bài học ({Math.max(course.lessonCount, lessons.length)})</h2>
            {lessons.length > 0 || pendingSlots.length > 0 ? (
              <ol className="course-lessons">
                {lessons.map(lesson => (
                  <li className="course-lesson" key={lesson.id}>
                    <div className="course-rail" aria-hidden="true">
                      <span className="course-rail-node">{lesson.position}</span>
                    </div>
                    <a className="course-lesson-row" href={'/lesson/' + lesson.id}>
                      <span className="course-lesson-meta">Bài {lesson.position}</span>
                      <strong className="course-lesson-title">{lesson.title}</strong>
                    </a>
                  </li>
                ))}
                {pendingSlots.map(position => (
                  <li className="course-lesson is-pending" key={'pending-' + position}>
                    <div className="course-rail" aria-hidden="true">
                      <span className="course-rail-node">{position}</span>
                    </div>
                    <div className="course-lesson-row" aria-disabled="true">
                      <span className="course-lesson-meta">Bài {position} · Đang sinh nội dung…</span>
                      <strong className="course-lesson-title muted">Tự động mở ngay khi hoàn tất</strong>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="card">Khóa học này chưa có bài học.</p>
            )}
          </section>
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
  return <article className="course-page preview-stack">
    <CourseData key={revision} id={courseId} load={loadCourse} missing="Không tìm thấy khóa học">{({ course, lessons }) => {
      const canRetry = course.status === 'failed' || course.status === 'generating'
      return <>
        <div className="preview-row">
          <BackLink href="/" label="Khóa học của bạn" />
          <div className="preview-chips">
            {canRetry && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={retrying}
                onClick={async () => {
                  setRetrying(true)
                  try {
                    const accepted = await retryGeneration(courseId)
                    sessionStorage.setItem('sopiskill.generation.job.' + courseId, accepted.jobId)
                    window.location.href = '/new/generating/' + encodeURIComponent(accepted.jobId)
                  } catch {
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
                try {
                  await deleteCourse(courseId)
                  window.location.href = '/'
                } catch {
                  setDeleting(false)
                }
              }}
            >
              {deleting ? 'Đang xóa…' : 'Xóa khóa học'}
            </button>
          </div>
        </div>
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
      </>
    }}</CourseData>
  </article>
}
