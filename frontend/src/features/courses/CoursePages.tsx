import { useState } from 'react'
import type { CourseStatus } from '@sopiskill/shared'
import demo from '../../handoff/demo.json'
import Icon from '../../handoff/Icon'
import { AdaptiveRecommendationPanel } from '../learning/AdaptiveOverview'
import { loadCourseAdaptiveOverview } from '../learning/api'
import { listCourses, loadCourse } from './api'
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

export function Home() {
  const [page, setPage] = useState(1)
  return <section className="preview-home preview-stack">
    <header className="section-head"><h1>Khóa học của bạn</h1>
      <a className="btn btn-light" href="/new"><Icon name="plus" /> Tạo bản nháp</a></header>
    <CourseData id={page} load={listCourses}>{({ data, meta }) => <>
      {data.length ? <div className="course-grid">{data.map(course =>
        <a className="course-card" href={'/course/' + course.id} key={course.id}>
          <span className="course-card-meta">{statusLabels[course.status]}</span>
          <strong className="course-card-title">{course.title}</strong>
        </a>)}</div> : <p className="card">{page === 1 ? 'Bạn chưa có khóa học nào.' : 'Trang này chưa có khóa học.'}</p>}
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
  return <article className="course-page preview-stack">
    <a href="/">‹ Khóa học của bạn</a>
    <CourseData id={courseId} load={loadCourse} missing="Không tìm thấy khóa học">{({ course, lessons }) => <>
      <header className="preview-stack"><p className="eyebrow">{statusLabels[course.status]}</p>
        <h1 className="course-topic">{course.title}</h1>
        {course.description && <p className="course-copy">{course.description}</p>}
      </header>
      <CourseData id={course.id} load={loadCourseAdaptiveOverview}>
        {overview => <AdaptiveRecommendationPanel overview={overview} lessons={lessons} />}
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
    </>}</CourseData>
  </article>
}
