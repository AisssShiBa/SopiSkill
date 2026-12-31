import { useEffect, useState } from 'react'
import { lessonResultsResponseSchema } from '@sopiskill/shared'
import Icon from '../../handoff/Icon'
import { request } from '../../shared/api/client'
import { BackLink, Progress } from '../../shared/ui/primitives'
import { listLessons, loadLesson } from '../courses/api'
import { CourseData } from '../courses/CourseData'
import { AdaptiveRecommendationPanel } from './AdaptiveOverview'
import {
  LessonBlocksView,
  RichLessonBody,
  type ExtendedLessonBlocks,
} from './LessonBlocksView'
import { LessonQuizSection } from './LessonQuizSection'
import { prerequisitesMet } from './skillTransfer'
import { loadCourseAdaptiveOverview, loadLessonQuestions, loadKnowledgeMap } from './api'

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
  const checkId = new URLSearchParams(window.location.search).get('check')
  const [phase, setPhase] = useState<'theory' | 'quiz'>(checkId ? 'quiz' : 'theory')
  const [theoryStep, setTheoryStep] = useState(0)
  const [showAll, setShowAll] = useState(false)
  const [outlineOpen, setOutlineOpen] = useState(false)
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

  return (
    <article className="reading-column lesson-page">
      <CourseData id={lessonId} load={loadLesson} missing="Không tìm thấy bài học">
        {lesson => {
          const blocks = (lesson.blocks ?? null) as ExtendedLessonBlocks | null
          const hasInteractiveMedia = Boolean(
            blocks &&
            ((blocks.codeExamples?.length ?? 0) > 0 ||
              (blocks.plots?.length ?? 0) > 0 ||
              (blocks.figures?.length ?? 0) > 0),
          )
          const theoryStepCount = blocks ? blocks.sections.length + (hasInteractiveMedia ? 1 : 0) : 1
          const totalUnits = theoryStepCount + 1
          const currentUnit = phase === 'quiz'
            ? totalUnits
            : showAll
              ? theoryStepCount
              : Math.min(theoryStep + 1, theoryStepCount)
          const headerPercent = Math.round((currentUnit / totalUnits) * 100)
          const onLastTheoryStep = !blocks || showAll || theoryStep >= theoryStepCount - 1

          function goPrev() {
            if (phase === 'quiz') {
              setPhase('theory')
              setTheoryStep(Math.max(0, theoryStepCount - 1))
              window.scrollTo(0, 0)
            } else if (theoryStep > 0) {
              setShowAll(false)
              setTheoryStep(prev => Math.max(0, prev - 1))
              window.scrollTo(0, 0)
            }
          }

          function goNext() {
            if (phase === 'theory') {
              if (!onLastTheoryStep) {
                setTheoryStep(prev => prev + 1)
                window.scrollTo(0, 0)
              } else {
                setPhase('quiz')
                setOutlineOpen(false)
                window.scrollTo(0, 0)
              }
            }
          }

          return (
            <>
              <header className="lesson-header">
                <a
                  href={'/course/' + lesson.courseId}
                  className="btn-icon back-link lesson-exit-btn"
                  aria-label="Về lộ trình"
                >
                  <Icon name="close" size={20} />
                </a>
                <Progress value={headerPercent} label="Tiến độ bài học" />
                <span className="lesson-counter">
                  {currentUnit}/{totalUnits}
                </span>
                <button
                  type="button"
                  className={'btn-icon' + (outlineOpen ? ' is-active-icon' : '')}
                  aria-label="Mục lục bài học"
                  aria-expanded={outlineOpen}
                  onClick={() => setOutlineOpen(prev => !prev)}
                >
                  <Icon name="book" size={19} />
                </button>
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="Hỏi Sopi"
                  onClick={() => openTutor({ courseId: lesson.courseId, lessonId: lesson.id })}
                >
                  <Icon name="chat" size={19} />
                </button>
              </header>

              {offline && (
                <div className="preview-chips" style={{ marginBottom: 'var(--space-md)' }}>
                  <span className="pill" data-testid="lesson-offline-badge">
                    Đang học offline (đã lưu trên máy)
                  </span>
                </div>
              )}

              {outlineOpen && (
                <nav className="card lesson-outline-card preview-stack" aria-label="Mục lục bài học">
                  <div className="preview-row">
                    <strong>Mục lục · Bài {lesson.position}</strong>
                    {blocks && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setPhase('theory')
                          setShowAll(prev => !prev)
                          setOutlineOpen(false)
                        }}
                      >
                        {showAll ? 'Xem từng phần' : 'Xem toàn bộ'}
                      </button>
                    )}
                  </div>
                  <ol className="outline-list">
                    {blocks ? (
                      blocks.sections.map((section, idx) => (
                        <li key={`${section.heading}-${idx}`}>
                          <button
                            type="button"
                            className={'list-group-row' + (phase === 'theory' && !showAll && theoryStep === idx ? ' is-outline-active' : '')}
                            onClick={() => {
                              setPhase('theory')
                              setShowAll(false)
                              setTheoryStep(idx)
                              setOutlineOpen(false)
                              window.scrollTo(0, 0)
                            }}
                          >
                            <span className="summary-index">{idx + 1}.</span>
                            <span>{section.heading}</span>
                          </button>
                        </li>
                      ))
                    ) : (
                      <li>
                        <button
                          type="button"
                          className="list-group-row"
                          onClick={() => {
                            setPhase('theory')
                            setOutlineOpen(false)
                          }}
                        >
                          <span className="summary-index">1.</span>
                          <span>{lesson.title}</span>
                        </button>
                      </li>
                    )}
                    <li>
                      <button
                        type="button"
                        className={'list-group-row' + (phase === 'quiz' ? ' is-outline-active' : '')}
                        onClick={() => {
                          setPhase('quiz')
                          setOutlineOpen(false)
                          window.scrollTo(0, 0)
                        }}
                      >
                        <span className="summary-index">★</span>
                        <span>Bài tập kiểm tra &amp; Củng cố</span>
                      </button>
                    </li>
                  </ol>
                </nav>
              )}

              {phase === 'theory' ? (
                <section className="lesson-step-panel preview-stack">
                  {blocks ? (
                    <LessonBlocksView
                      blocks={blocks}
                      step={theoryStep}
                      showAll={showAll}
                      lessonTitle={lesson.title}
                      lessonPosition={lesson.position}
                    />
                  ) : (
                    <div className="lesson-editorial preview-stack">
                      <p className="eyebrow">Bài {lesson.position}</p>
                      <h1 className="lesson-editorial-title">{lesson.title}</h1>
                      <RichLessonBody body={lesson.content} />
                    </div>
                  )}
                </section>
              ) : (
                <section className="lesson-step-panel preview-stack">
                  <div className="preview-row">
                    <div>
                      <p className="eyebrow">Bài {lesson.position} · Kiểm tra hiểu bài</p>
                      <h1 className="lesson-editorial-title">{lesson.title}</h1>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setPhase('theory')
                        window.scrollTo(0, 0)
                      }}
                    >
                      ← Xem lại lý thuyết
                    </button>
                  </div>

                  <CourseData key={questionRevision} id={lesson.id} load={loadLessonQuestions}>
                    {questions => {
                      const quiz = (items: typeof questions) => (
                        <LessonQuizSection
                          lessonId={lesson.id}
                          questions={items}
                          onSubmitted={() => setAdaptiveRevision(rev => rev + 1)}
                          onReloadQuestions={() => setQuestionRevision(rev => rev + 1)}
                          onAskSopi={questionVersionId =>
                            openTutor({ courseId: lesson.courseId, lessonId: lesson.id, questionVersionId })
                          }
                        />
                      )
                      if (!checkId) return quiz(questions)
                      return (
                        <CourseData id={lesson.courseId} load={loadKnowledgeMap}>
                          {map => {
                            const skill = map.skills.find(item => item.skillId === checkId)
                            const selected = questions
                              .filter(q =>
                                skill?.quizQuestions.some(
                                  link =>
                                    link.lessonId === lesson.id &&
                                    link.questionVersionId === q.questionVersionId,
                                ),
                              )
                              .slice(0, 3)
                            if (!skill || !selected.length || !prerequisitesMet(skill, map.skills)) {
                              return (
                                <p>
                                  Chưa có bài kiểm tra phù hợp.{' '}
                                  <a href={`/course/${lesson.courseId}`}>Về lộ trình</a>
                                </p>
                              )
                            }
                            return (
                              <>
                                <h2>Kiểm tra nhanh · {skill.name}</h2>
                                {selected.length < 3 && (
                                  <p className="muted">
                                    Bài này có {selected.length} câu phù hợp. Bạn có thể cần luyện thêm để đủ dữ liệu đánh giá.
                                  </p>
                                )}
                                {quiz(selected)}
                                <a className="link" href={`/lesson/${lesson.id}`}>
                                  Học toàn bộ bài này
                                </a>
                              </>
                            )
                          }}
                        </CourseData>
                      )
                    }}
                  </CourseData>

                  {!offline && (
                    <CourseData id={lesson.courseId} load={listLessons}>
                      {lessons => {
                        const index = lessons.findIndex(item => item.id === lesson.id)
                        const prev = lessons[index - 1]
                        const next = index >= 0 ? lessons[index + 1] : undefined
                        return (
                          <div className="preview-stack" style={{ marginTop: 'var(--space-lg)' }}>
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
                              {prev && (
                                <a className="btn btn-secondary btn-sm" href={'/lesson/' + prev.id}>
                                  ← Bài trước
                                </a>
                              )}
                              {next ? (
                                <a className="btn btn-secondary btn-sm" href={'/lesson/' + next.id}>
                                  Bài tiếp theo →
                                </a>
                              ) : (
                                <a className="btn btn-secondary btn-sm" href={'/course/' + lesson.courseId}>
                                  Trở về khóa học
                                </a>
                              )}
                            </nav>
                          </div>
                        )
                      }}
                    </CourseData>
                  )}
                </section>
              )}

              <footer className="lesson-bar">
                <div className="lesson-bar-inner">
                  {(phase === 'quiz' || theoryStep > 0) && (
                    <button
                      type="button"
                      className="lesson-bar-prev"
                      aria-label={phase === 'quiz' ? 'Xem lại lý thuyết' : 'Bước trước'}
                      onClick={goPrev}
                    >
                      <Icon name="arrowLeft" size={18} />
                    </button>
                  )}
                  <span className="lesson-bar-spacer" />
                  <button
                    type="button"
                    className="btn btn-secondary lesson-bar-secondary"
                    aria-label="Hỏi Sopi"
                    onClick={() => openTutor({ courseId: lesson.courseId, lessonId: lesson.id })}
                  >
                    <span className="lesson-bar-glyph" aria-hidden="true">
                      <Icon name="chat" size={18} />
                    </span>
                    <span className="lesson-bar-label">Hỏi Sopi</span>
                  </button>
                  {phase === 'theory' ? (
                    <button
                      type="button"
                      className="btn btn-light btn-lg lesson-bar-primary"
                      onClick={goNext}
                    >
                      {onLastTheoryStep ? 'Bắt đầu làm bài tập →' : 'Tiếp tục'}
                    </button>
                  ) : (
                    <a
                      className="btn btn-light btn-lg lesson-bar-primary"
                      href={`/lesson/${lessonId}/complete`}
                    >
                      Xem kết quả bài học
                    </a>
                  )}
                </div>
              </footer>
            </>
          )
        }}
      </CourseData>
    </article>
  )
}

async function loadResults(id: string) {
  const { data } = await request(`/lessons/${encodeURIComponent(id)}/results`, lessonResultsResponseSchema, { auth: true })
  return data
}

export function LessonResults({ lessonId }: { lessonId: string }) {
  return (
    <article className="reading-column preview-stack preview-complete">
      <CourseData id={lessonId} load={loadResults} missing="Không tìm thấy bài học">
        {lesson => {
          const attempted = lesson.questions.filter(q => q.latestAttempt)
          const correct = attempted.filter(q => q.latestAttempt?.isCorrect).length
          const wrong = attempted.length - correct
          const complete = attempted.length > 0 && attempted.length === lesson.questions.length
          const perfect = complete && correct === attempted.length
          const accuracy = attempted.length > 0 ? Math.round((correct / attempted.length) * 100) : 0

          return (
            <>
              <BackLink href={`/course/${lesson.courseId}`} label="Về lộ trình" />

              <section
                className={
                  'card preview-stack preview-complete-hero ' +
                  (perfect ? 'card-correct' : 'card-accent')
                }
              >
                <span className={'complete-trophy-badge' + (perfect ? ' is-perfect' : '')} aria-hidden="true">
                  <Icon name="trophy" size={26} />
                </span>
                <p className="eyebrow">
                  {perfect ? 'Hoàn hảo 100%!' : complete ? 'Đã hoàn thành câu hỏi' : 'Kết quả hiện tại'}
                </p>
                <h1>
                  {correct}/{lesson.questions.length} câu đúng
                </h1>
                <p className="muted">{lesson.title}</p>

                <div className="preview-metrics">
                  <div className="card">
                    <strong>{accuracy}%</strong>
                    <span className="muted">Độ chính xác</span>
                  </div>
                  <div className="card">
                    <strong>{attempted.length}/{lesson.questions.length}</strong>
                    <span className="muted">Đã nộp</span>
                  </div>
                  <div className="card">
                    <strong>{wrong}</strong>
                    <span className="muted">Cần ôn thêm</span>
                  </div>
                </div>
                <p className="caption muted">
                  Tính theo lần nộp Quiz gần nhất đã đồng bộ. Kết quả ôn tập được ghi riêng.
                </p>
              </section>

              <section className="card preview-row">
                <div className="preview-stack" style={{ gap: '2px' }}>
                  <strong>Lịch ôn tập ngắt quãng FSRS-6</strong>
                  <p className="caption muted">
                    {wrong > 0
                      ? 'Các câu làm sai đã được đưa ngay vào Sổ lỗi sai và thẻ ôn đến hạn.'
                      : 'Theo dõi độ nhớ và ôn tập lại đúng lúc để kiến thức bền vững.'}
                  </p>
                </div>
                <a className="btn btn-secondary btn-sm" href="/review">
                  Đi tới Ôn tập
                </a>
              </section>

              <section className="preview-stack" aria-label="Chi tiết từng câu">
                <h2 className="section-title">Chi tiết từng câu</h2>
                <ol className="lesson-result-list">
                  {lesson.questions.map(({ questionVersionId, prompt, latestAttempt }, index) => {
                    const rowClass = !latestAttempt
                      ? 'card'
                      : latestAttempt.isCorrect
                        ? 'lesson-result-row is-correct'
                        : 'lesson-result-row is-wrong'
                    return (
                      <li key={questionVersionId} className={rowClass}>
                        {latestAttempt ? (
                          <span className="lesson-result-mark" aria-hidden="true">
                            <Icon name={latestAttempt.isCorrect ? 'check' : 'close'} size={18} />
                          </span>
                        ) : (
                          <span className="summary-index" aria-hidden="true">
                            {index + 1}.
                          </span>
                        )}
                        <div className="lesson-result-body">
                          <p className="lesson-result-label">
                            Câu {index + 1} ·{' '}
                            {!latestAttempt ? 'Chưa nộp' : latestAttempt.isCorrect ? 'Chính xác' : 'Chưa đúng'}
                          </p>
                          <p className="lesson-result-prompt">{prompt}</p>
                        </div>
                      </li>
                    )
                  })}
                </ol>
              </section>

              <CourseData id={lesson.courseId} load={loadCourseAdaptiveOverview}>
                {overview => <AdaptiveRecommendationPanel overview={overview} currentLessonId={lessonId} />}
              </CourseData>

              <div className="preview-chips">
                <a className="btn btn-light" href={`/course/${lesson.courseId}`}>
                  Về khóa học
                </a>
                <a className="btn btn-secondary" href={`/lesson/${lessonId}`}>
                  Quay lại bài học
                </a>
                <a className="btn btn-secondary" href="/review">
                  Xem lịch ôn
                </a>
              </div>
            </>
          )
        }}
      </CourseData>
    </article>
  )
}
