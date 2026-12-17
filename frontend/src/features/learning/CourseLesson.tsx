import { useState } from 'react'
import { listLessons, loadLesson } from '../courses/api'
import { CourseData } from '../courses/CourseData'
import { AdaptiveRecommendationPanel } from './AdaptiveOverview'
import { LessonQuizSection } from './LessonQuizSection'
import { loadCourseAdaptiveOverview, loadLessonQuestions } from './api'

export function CourseLesson({ lessonId, openTutor }: { lessonId: string; openTutor: () => void }) {
  const [adaptiveRevision, setAdaptiveRevision] = useState(0)
  const [questionRevision, setQuestionRevision] = useState(0)

  return <article className="reading-column preview-stack">
    <CourseData id={lessonId} load={loadLesson} missing="Không tìm thấy bài học">{lesson => <>
      <header className="preview-stack"><a href={'/course/' + lesson.courseId}>‹ Về lộ trình</a>
        <p className="eyebrow">Bài {lesson.position}</p><h1 className="course-topic">{lesson.title}</h1>
      </header>
      <p className="course-copy">{lesson.content || 'Bài học này chưa có nội dung.'}</p>

      <CourseData key={questionRevision} id={lesson.id} load={loadLessonQuestions}>
        {questions => (
          <LessonQuizSection
            questions={questions}
            onSubmitted={() => setAdaptiveRevision(rev => rev + 1)}
            onReloadQuestions={() => setQuestionRevision(rev => rev + 1)}
          />
        )}
      </CourseData>

      <CourseData id={lesson.courseId} load={listLessons}>{lessons => {
        const index = lessons.findIndex(item => item.id === lesson.id)
        const prev = lessons[index - 1]
        const next = index >= 0 ? lessons[index + 1] : undefined
        return <>
          <CourseData key={adaptiveRevision} id={lesson.courseId} load={loadCourseAdaptiveOverview}>
            {overview => (
              <AdaptiveRecommendationPanel
                overview={overview}
                lessons={lessons}
                currentLessonId={lesson.id}
              />
            )}
          </CourseData>
          <nav className="preview-chips" aria-label="Điều hướng bài học">
            {prev && <a className="btn btn-secondary" href={'/lesson/' + prev.id}>Bài trước</a>}
            {next ? <a className="btn btn-light" href={'/lesson/' + next.id}>Bài tiếp theo</a>
              : <a className="btn btn-light" href={'/course/' + lesson.courseId}>Trở về khóa học</a>}
          </nav>
        </>
      }}</CourseData>

      <aside className="preview-chips"><button className="btn btn-secondary" onClick={openTutor}>Hỏi Sopi · Xem thử</button>
        <a href="/sources">Tài liệu · Xem thử</a></aside>
    </>}</CourseData>
  </article>
}
