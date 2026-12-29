import { useEffect, useState } from 'react'
import { BackLink } from '../../shared/ui/primitives'
import { listLessons, loadLesson } from '../courses/api'
import { CourseData } from '../courses/CourseData'
import { AdaptiveRecommendationPanel } from './AdaptiveOverview'
import { LessonBlocksView } from './LessonBlocksView'
import { LessonQuizSection } from './LessonQuizSection'
import { loadCourseAdaptiveOverview, loadLessonQuestions } from './api'

export type TutorContext = {
  courseId?: string
  lessonId?: string
  questionVersionId?: string
}

export function CourseLesson({
  lessonId,
  openTutor,
}: {
  lessonId: string
  openTutor: (context?: TutorContext) => void
}) {
  const [adaptiveRevision, setAdaptiveRevision] = useState(0)
  const [questionRevision, setQuestionRevision] = useState(0)
  const [phase, setPhase] = useState<'theory' | 'quiz'>('theory')
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false)

  useEffect(() => {
    const onOnline = () => setOffline(false)
    const onOffline = () => setOffline(true)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  return <article className="reading-column preview-stack">
    <CourseData id={lessonId} load={loadLesson} missing="Không tìm thấy bài học">{lesson => <>
      <header className="preview-stack"><BackLink href={'/course/' + lesson.courseId} label="Về lộ trình" />
        <div className="preview-row">
          <p className="eyebrow">Bài {lesson.position}</p>
          {offline && (
            <span className="pill" data-testid="lesson-offline-badge">
              Đang học offline (đã lưu trên máy)
            </span>
          )}
        </div>
        <h1 className="course-topic">{lesson.title}</h1>
      </header>
      {phase === 'theory' ? (
        <>
          {lesson.blocks ? <LessonBlocksView blocks={lesson.blocks} /> : <p className="course-copy">{lesson.content}</p>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'var(--space-md)' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setPhase('quiz')}
            >
              Bắt đầu làm bài tập →
            </button>
          </div>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-sm)' }}>
            <button
              type="button"
              className="btn btn-light btn-sm"
              onClick={() => setPhase('theory')}
            >
              ← Xem lại lý thuyết
            </button>
          </div>
          <CourseData key={questionRevision} id={lesson.id} load={loadLessonQuestions}>
            {questions => (
              <LessonQuizSection
                lessonId={lesson.id}
                questions={questions}
                onSubmitted={() => setAdaptiveRevision(rev => rev + 1)}
                onReloadQuestions={() => setQuestionRevision(rev => rev + 1)}
                onAskSopi={questionVersionId =>
                  openTutor({ courseId: lesson.courseId, lessonId: lesson.id, questionVersionId })
                }
              />
            )}
          </CourseData>

          {!offline && (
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
          )}
        </>
      )}

      <aside className="preview-chips">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => openTutor({ courseId: lesson.courseId, lessonId: lesson.id })}
        >
          Hỏi Sopi
        </button>
        <a className="btn btn-light btn-sm" href="/sources">Tài liệu nguồn</a>
      </aside>
    </>}</CourseData>
  </article>
}
