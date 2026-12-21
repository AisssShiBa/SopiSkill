import { useState } from 'react'
import type { CourseStatus, CourseSummaryDTO, LearnerStateDTO } from '@sopiskill/shared'
import demo from '../../handoff/demo.json'
import Icon from '../../handoff/Icon'
import { useAuth } from '../auth/auth-context'
import { resolveUserDisplayName } from '../../shared/auth/displayName'
import { AdaptiveRecommendationPanel } from '../learning/AdaptiveOverview'
import { loadCourseAdaptiveOverview } from '../learning/api'
import { listCourses, loadCourse } from './api'
import { Progress } from '../../shared/ui/primitives'
import { CourseReview } from './CourseReview'
import { CourseData } from './CourseData'

const statusLabels: Record<CourseStatus, string> = {
  draft: 'Bản nháp', awaiting_approval: 'Chờ duyệt', generating: 'Đang tạo',
  ready: 'Sẵn sàng', failed: 'Tạo thất bại', archived: 'Đã lưu trữ',
}

export function WeekChart({ days }: { days: typeof demo.home.weekRecap.days }) {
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
    <details className="course-disclosure"><summary>Hoạt động tuần này · Xem thử</summary>
      <WeekChart days={demo.home.weekRecap.days} />
      <p className="caption muted">{demo.home.weekRecap.xpThisWeek} XP mẫu</p>
    </details>
  </section>
}

export function CoursePath({ courseId }: { courseId: string }) {
  const [revision, setRevision] = useState(0)
  const jobId = sessionStorage.getItem('sopiskill.generation.job.' + courseId)
  return <article className="course-page preview-stack">
    <a href="/">‹ Khóa học của bạn</a>
    <CourseData key={revision} id={courseId} load={loadCourse} missing="Không tìm thấy khóa học">{({ course, lessons }) => <>
      <header className="preview-stack"><p className="eyebrow">{statusLabels[course.status]}</p>
        <h1 className="course-topic">{course.title}</h1>
        {course.description && <p className="course-copy">{course.description}</p>}
      </header>
      {course.status === 'awaiting_approval'
        ? <CourseReview courseId={course.id} lessons={lessons} onApproved={() => setRevision(value => value + 1)} />
        : <>
          {course.status === 'generating' && jobId && <a href={'/new/generating/' + jobId}>Theo dõi tiến độ tạo khóa học</a>}
          {course.progress && <div className="card preview-stack">
            <CourseApiProgress progress={course.progress} />
            {course.resumeLessonId && (
              <div>
                <a className="btn btn-light btn-sm" href={'/lesson/' + course.resumeLessonId}>
                  <Icon name="play" /> Tiếp tục học
                </a>
              </div>
            )}
          </div>}
          <CourseData id={course.id} load={loadCourseAdaptiveOverview}>
            {overview => <>
              {!course.progress && <CourseProgress skills={overview.learnerState.skills} />}
              <AdaptiveRecommendationPanel overview={overview} lessons={lessons} />
            </>}
          </CourseData>
          <section className="preview-stack"><h2>Lộ trình bài học ({course.lessonCount})</h2>
            {lessons.length ? <ol className="course-lessons">{lessons.map(lesson =>
              <li className="course-lesson" key={lesson.id}>
                <div className="course-rail" aria-hidden="true"><span className="course-rail-node">{lesson.position}</span></div>
                <a className="course-lesson-row" href={'/lesson/' + lesson.id}>
                  <span className="course-lesson-meta">Bài {lesson.position}</span><strong className="course-lesson-title">{lesson.title}</strong>
                </a>
              </li>)}</ol> : <p className="card">Khóa học này chưa có bài học.</p>}
          </section>
        </>}
    </>}</CourseData>
  </article>
}
