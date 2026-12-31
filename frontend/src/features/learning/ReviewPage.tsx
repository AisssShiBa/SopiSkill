import { useEffect, useState } from 'react'
import type { ReviewCardDTO } from '@sopiskill/shared'
import Icon from '../../handoff/Icon'
import { ApiError } from '../../shared/api/client'
import { Progress } from '../../shared/ui/primitives'
import { CourseData } from '../courses/CourseData'
import { prerequisitesMet, transferSource } from './skillTransfer'
import { MASTERY_DISPLAY, POLICY_ACTION_LABELS, reasonLabel } from './adaptiveDisplay'
import {
  generateIdempotencyKey,
  loadDueReviews,
  loadKnowledgeMapOverview,
  loadReviewOverview,
  submitReviewCard,
  type KnowledgeMapOverview,
  type ReviewSkillStatus,
  type ReviewSubmitResultDTO,
} from './api'
import type { TutorContext } from './CourseLesson'
import {
  buildReviewSubmitPayload,
  createInitialAnswerDraft,
  isQuizDraftReady,
  QUESTION_TYPE_LABELS,
  type QuizAnswerDraft,
} from './quizSubmission'

type ReviewTab = 'due' | 'olm' | 'mistakes'
type ReviewFilter = 'all' | ReviewSkillStatus

const FILTER_OPTIONS: { value: ReviewFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'needs_review', label: 'Cần ôn lại' },
  { value: 'learning', label: 'Đang học' },
  { value: 'insufficient_data', label: 'Chưa đủ dữ liệu' },
]

const CARD_STATE_LABELS: Record<ReviewCardDTO['state'], string> = {
  new: 'Thẻ mới',
  learning: 'Đang học',
  review: 'Ôn tập',
  relearning: 'Học lại',
}

const RATING_LABELS: Record<ReviewSubmitResultDTO['rating'], string> = {
  again: 'Ôn lại sớm',
  hard: 'Khó',
  good: 'Tốt',
  easy: 'Dễ',
}

type CardRunState = {
  draft: QuizAnswerDraft
  idempotencyKey: string
  durationMs?: number
  startedAt: number
  submitting: boolean
  result: ReviewSubmitResultDTO | null
  errorMessage: string | null
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Chưa có'
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

function DueReviewDeck({
  cards,
  skillCourseMap,
  openTutor,
  onReviewed,
}: {
  cards: readonly ReviewCardDTO[]
  skillCourseMap: Map<string, string>
  openTutor?: (context?: TutorContext) => void
  onReviewed: (result: ReviewSubmitResultDTO) => void
}) {
  const [defaultStartedAt] = useState(() => Date.now())
  const [states, setStates] = useState<Record<string, CardRunState>>({})

  function getState(card: ReviewCardDTO): CardRunState {
    return states[card.cardId] ?? {
      draft: createInitialAnswerDraft(card.question),
      idempotencyKey: generateIdempotencyKey(),
      startedAt: defaultStartedAt,
      submitting: false,
      result: null,
      errorMessage: null,
    }
  }

  function updateDraft(card: ReviewCardDTO, updater: (draft: QuizAnswerDraft) => QuizAnswerDraft) {
    setStates(prev => {
      const current = prev[card.cardId] ?? {
        draft: createInitialAnswerDraft(card.question),
        idempotencyKey: generateIdempotencyKey(),
        startedAt: defaultStartedAt,
        submitting: false,
        result: null,
        errorMessage: null,
      }
      return {
        ...prev,
        [card.cardId]: {
          ...current,
          durationMs: undefined,
          draft: updater(current.draft),
          idempotencyKey: current.result || current.errorMessage ? generateIdempotencyKey() : current.idempotencyKey,
          errorMessage: null,
        },
      }
    })
  }

  async function handleSubmit(card: ReviewCardDTO) {
    const current = getState(card)
    if (current.submitting || current.result) return

    const durationMs = current.durationMs ?? Math.max(0, Math.min(3_600_000, Math.round(Date.now() - current.startedAt)))
    const validated = buildReviewSubmitPayload(card.question, current.draft, {
      durationMs,
      hintMode: 'two_try',
    })
    if (!validated.ok) {
      setStates(prev => ({
        ...prev,
        [card.cardId]: { ...current, errorMessage: validated.error },
      }))
      return
    }

    setStates(prev => ({
      ...prev,
      [card.cardId]: { ...current, submitting: true, errorMessage: null },
    }))

    try {
      const result = await submitReviewCard(card.cardId, validated.payload, current.idempotencyKey)
      setStates(prev => ({
        ...prev,
        [card.cardId]: { ...current, submitting: false, result, errorMessage: null },
      }))
      onReviewed(result)
    } catch (error) {
      setStates(prev => ({
        ...prev,
        [card.cardId]: {
          ...current,
          durationMs,
          submitting: false,
          errorMessage: error instanceof ApiError ? `${error.code}: ${error.message}` : 'Không thể nộp lượt ôn tập. Vui lòng thử lại.',
        },
      }))
    }
  }

  return (
    <section className="preview-stack" aria-label="Thẻ ôn tập Active Recall đến hạn">
      {cards.map((card, index) => {
        const state = getState(card)
        const question = card.question
        const ready = isQuizDraftReady(question, state.draft)
        const hasResult = state.result !== null
        const courseId = skillCourseMap.get(card.skillId)

        return (
          <article key={card.cardId} className="card preview-stack">
            <div className="preview-row">
              <div className="preview-chips">
                <span className="eyebrow">Thẻ {index + 1} · {card.skillName}</span>
                <span className="pill">{CARD_STATE_LABELS[card.state]}</span>
                <span className="pill">{QUESTION_TYPE_LABELS[question.type]}</span>
              </div>
            </div>

            <h3>{question.prompt}</h3>

            {question.type === 'single_choice' && (
              <fieldset className="preview-options" disabled={state.submitting || hasResult}>
                <legend className="sr-only">Chọn đáp án cho thẻ {index + 1}</legend>
                {question.options.map((option, optIdx) => {
                  const selected = state.draft.selectedOptionId === option.id
                  const letter = String.fromCharCode(65 + optIdx)
                  const gradedClass =
                    selected && state.result
                      ? state.result.correct
                        ? ' is-correct'
                        : ' is-wrong'
                      : ''
                  return (
                    <label
                      key={option.id}
                      className={'quiz-option' + (selected ? ' selected' : '') + gradedClass}
                    >
                      <input
                        className="sr-only"
                        type="radio"
                        name={`review-card-${card.cardId}`}
                        checked={selected}
                        onChange={() => updateDraft(card, draft => ({ ...draft, selectedOptionId: option.id }))}
                      />
                      <span className="option-letter" aria-hidden="true">{letter}</span>
                      <span>{option.text}</span>
                    </label>
                  )
                })}
              </fieldset>
            )}

            {question.type === 'blank' && (
              <fieldset className="preview-stack" disabled={state.submitting || hasResult}>
                <legend className="sr-only">Điền khuyết cho thẻ {index + 1}</legend>
                <p className="course-copy">{question.promptPayload.template}</p>
                {Array.from({ length: question.promptPayload.blankCount }, (_, blankIdx) => (
                  <label key={blankIdx} className="field">
                    Chỗ trống {blankIdx + 1}
                    <input
                      className="input"
                      type="text"
                      maxLength={500}
                      value={state.draft.blankValues[blankIdx] ?? ''}
                      onChange={event => {
                        const value = event.target.value
                        updateDraft(card, draft => {
                          const next = Array.from(
                            { length: question.promptPayload.blankCount },
                            (_, i) => (i === blankIdx ? value : (draft.blankValues[i] ?? '')),
                          )
                          return { ...draft, blankValues: next }
                        })
                      }}
                    />
                  </label>
                ))}
              </fieldset>
            )}

            {question.type === 'short' && (
              <fieldset className="preview-stack" disabled={state.submitting || hasResult}>
                <legend className="sr-only">Trả lời ngắn cho thẻ {index + 1}</legend>
                <label className="field">
                  Câu trả lời của bạn
                  <textarea
                    className="input"
                    rows={3}
                    maxLength={question.promptPayload.maxLength}
                    value={state.draft.shortText}
                    onChange={event => {
                      const text = event.target.value
                      updateDraft(card, draft => ({ ...draft, shortText: text }))
                    }}
                  />
                </label>
              </fieldset>
            )}

            {question.type === 'match' && (
              <fieldset className="preview-stack" disabled={state.submitting || hasResult}>
                <legend className="sr-only">Ghép cặp cho thẻ {index + 1}</legend>
                <div className="preview-list">
                  {question.promptPayload.left.map(leftItem => (
                    <label key={leftItem.id} className="card preview-row">
                      <span><strong>{leftItem.text}</strong></span>
                      <select
                        className="input quiz-match-select"
                        aria-label={`Ghép mục ${leftItem.text}`}
                        value={state.draft.matchPairs[leftItem.id] ?? ''}
                        onChange={event => {
                          const rightId = event.target.value
                          updateDraft(card, draft => ({
                            ...draft,
                            matchPairs: { ...draft.matchPairs, [leftItem.id]: rightId },
                          }))
                        }}
                      >
                        <option value="">-- Chọn mục tương ứng --</option>
                        {question.promptPayload.right.map(rightItem => (
                          <option key={rightItem.id} value={rightItem.id}>{rightItem.text}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            <div className="preview-chips">
              <button
                type="button"
                className="btn btn-light"
                disabled={!ready || state.submitting || hasResult}
                onClick={() => { void handleSubmit(card) }}
              >
                {state.submitting ? 'Đang chấm…' : 'Nộp bài ôn tập'}
              </button>
              {openTutor && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => openTutor({ courseId, questionVersionId: question.questionVersionId })}
                >
                  Hỏi Sopi về câu này
                </button>
              )}
            </div>

            <details className="caption muted">
              <summary>Thông tin lịch ôn</summary>
              Độ ổn định {card.stability.toFixed(1)} ngày · Độ khó {card.difficulty.toFixed(1)}/10
            </details>
            {state.errorMessage && (
              <p className="card card-wrong" role="alert">{state.errorMessage}</p>
            )}

            {state.result && (
              <div
                role="status"
                className={'card preview-stack ' + (state.result.correct ? 'card-correct' : 'card-wrong')}
              >
                <div className="preview-row">
                  <strong>{state.result.correct ? 'Chính xác!' : 'Cần ôn thêm'}</strong>
                  <div className="preview-chips">
                    <span className="pill">FSRS-6: {RATING_LABELS[state.result.rating]}</span>
                    {state.result.mistakeResolved && (
                      <span className="badge badge-success">Đã khắc phục lỗi sai</span>
                    )}
                  </div>
                </div>
                <p className="caption muted">
                  Lịch ôn tiếp theo: {formatDateTime(state.result.nextDueAt)}
                  {' · '}S = {state.result.stability.toFixed(1)}d · D = {state.result.difficulty.toFixed(1)}
                </p>
              </div>
            )}
          </article>
        )
      })}
    </section>
  )
}

function SkillReviewFallback() {
  const [filter, setFilter] = useState<ReviewFilter>('all')

  return (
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
                Tất cả kỹ năng hiện có đều ổn định. Bạn có thể xem Bản đồ tri thức hoặc tạo khóa học mới.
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
              <div className="card"><strong>{needsReviewCount}</strong><span className="muted">Cần ôn lại</span></div>
              <div className="card"><strong>{learningCount}</strong><span className="muted">Đang học</span></div>
              <div className="card"><strong>{insufficientCount}</strong><span className="muted">Chưa đủ dữ liệu</span></div>
            </div>

            <div
              className="preview-chips"
              role="tablist"
              aria-label="Lọc trạng thái kỹ năng"
              onKeyDown={event => {
                const idx = FILTER_OPTIONS.findIndex(option => option.value === filter)
                if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
                  event.preventDefault()
                  const delta = event.key === 'ArrowRight' ? 1 : -1
                  const nextIdx = (idx + delta + FILTER_OPTIONS.length) % FILTER_OPTIONS.length
                  setFilter(FILTER_OPTIONS[nextIdx].value)
                  event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIdx]?.focus()
                }
              }}
            >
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

            <ul className="preview-list">
              {visibleItems.map(item => {
                const mastery = MASTERY_DISPLAY[item.status]
                const targetHref = item.targetLessonId ? `/lesson/${item.targetLessonId}` : `/course/${item.courseId}`
                const ctaLabel = item.targetLessonId
                  ? item.targetLessonPosition !== null ? `Luyện Bài ${item.targetLessonPosition}` : 'Mở bài luyện tập'
                  : 'Mở khóa học'

                return (
                  <li key={`${item.courseId}:${item.skillId}`} className={'card preview-stack' + (item.recommendedAction ? ' preview-selected' : '')}>
                    <div className="preview-row">
                      <div className="preview-stack">
                        <span className="caption muted"><a className="link" href={`/course/${item.courseId}`}>{item.courseTitle}</a></span>
                        <h3>{item.skillKey} · {item.skillName}</h3>
                      </div>
                      <span className={mastery.badgeClass}>{mastery.label}</span>
                    </div>
                    {item.recommendedAction && (
                      <div className="preview-takeaway">
                        <strong>{POLICY_ACTION_LABELS[item.recommendedAction.action]}</strong>
                        {' · '}
                        <span className="pill" title={item.recommendedAction.reasonCode}>{reasonLabel(item.recommendedAction.reasonCode)}</span>
                        <p>{item.recommendedAction.message}</p>
                      </div>
                    )}
                    <div className="preview-row">
                      <span className="caption muted">
                        {item.targetLessonTitle ? `Bài liên quan: ${item.targetLessonTitle}` : 'Mở lộ trình khóa học để chọn bài học'}
                      </span>
                      <a className="btn btn-light btn-sm" href={targetHref}><Icon name="play" /> {ctaLabel}</a>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      }}
    </CourseData>
  )
}

function KnowledgeMapView({ overview }: { overview: KnowledgeMapOverview }) {
  if (overview.courses.length === 0) {
    return (
      <section className="card preview-stack">
        <h2>Bản đồ tri thức chưa có dữ liệu</h2>
        <p className="muted">Hãy hoàn thành một vài câu hỏi trong khóa học để hệ thống tính xác suất thành thạo p̂ và độ nhớ R(t).</p>
        <div><a className="btn btn-light" href="/">Về danh sách khóa học</a></div>
      </section>
    )
  }

  return (
    <section className="preview-stack knowledge-map" aria-label="Bản đồ tri thức Open Learner Model">
      {overview.courses.map(course => {
        const { courseId, courseTitle, knowledgeMap, lessons } = course
        return (
          <section key={courseId} className="card preview-stack">
            <div className="preview-row">
              <div>
                <p className="eyebrow">Open Learner Model</p>
                <h2><a href={`/course/${courseId}`}>{courseTitle}</a></h2>
              </div>
              <span className="pill">{knowledgeMap.modelType} · {knowledgeMap.modelVersion}</span>
            </div>

            <ul className="preview-list">
              {knowledgeMap.skills.map(skill => {
                const mastery = MASTERY_DISPLAY[skill.masteryStatus]
                const pHatPct = Math.round(skill.pHat * 100)
                const retrievabilityPct = Math.round(skill.retrievability * 100)
                const source = transferSource(skill, course, overview.courses)
                const available = prerequisitesMet(skill, knowledgeMap.skills)
                const targetLesson = available && lessons.find(lesson =>
                  skill.quizQuestions.some(q => q.lessonId === lesson.id))

                return (
                  <li key={skill.skillId} className="card preview-stack">
                    <div className="preview-row">
                      <strong>{skill.skillKey} · {skill.name}</strong>
                      <div className="preview-chips">
                        {skill.openMistakes.length > 0 && (
                          <span className="badge badge-danger">{skill.openMistakes.length} lỗi mở</span>
                        )}
                        <span className={mastery.badgeClass}>{mastery.label}</span>
                      </div>
                    </div>

                    {source && targetLesson && (
                      <div className="quiz-hint-card preview-stack">
                        <strong>Bạn đã học “{source.name}” trong khóa {source.courseTitle}</strong>
                        <p>Thử tối đa 3 câu của bài này để kiểm tra lại. Điểm được tính riêng cho khóa hiện tại.</p>
                        <a className="btn btn-primary btn-sm" href={`/lesson/${targetLesson.id}?check=${skill.skillId}`}>
                          Kiểm tra kiến thức đã học
                        </a>
                      </div>
                    )}
                    {!available && <p className="caption muted">Hãy hoàn thành các kỹ năng tiên quyết trước.</p>}
                    {knowledgeMap.modelType === 'bayesian_fsrs6' && <div className="olm-meters">
                      <div className="preview-stack">
                        <div className="preview-row">
                          <span className="caption">Xác suất thành thạo (p̂)</span>
                          <strong>{pHatPct}%</strong>
                        </div>
                        <Progress value={pHatPct} label={`Xác suất thành thạo ${skill.name}`} />
                      </div>

                      <div className="preview-stack">
                        <div className="preview-row">
                          <span className="caption">Độ nhớ hiện tại R(t)</span>
                          <strong>{retrievabilityPct}%</strong>
                        </div>
                        <Progress value={retrievabilityPct} label={`Độ nhớ R(t) ${skill.name}`} />
                      </div>
                    </div>}

                    <div className="preview-row">
                      <span className="caption muted">
                        Ôn gần nhất: {formatDateTime(skill.lastReviewAt)} · Đến hạn: {formatDateTime(skill.nextDueAt)}
                      </span>
                      {targetLesson && (
                        <a className="btn btn-secondary btn-sm" href={`/lesson/${targetLesson.id}`}>
                          <Icon name="play" /> Mở Bài {targetLesson.position}
                        </a>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </section>
  )
}

function MistakesBookView({
  overview,
  openTutor,
}: {
  overview: KnowledgeMapOverview
  openTutor?: (context?: TutorContext) => void
}) {
  if (overview.openMistakes.length === 0) {
    return (
      <section className="card card-correct preview-stack">
        <h2>Sổ lỗi sai đang trống!</h2>
        <p className="muted">Bạn không còn câu hỏi nào chưa khắc phục. Khi bạn làm sai câu Quiz, hệ thống sẽ ghi nhận tại đây để luyện lại.</p>
      </section>
    )
  }

  return (
    <section className="preview-stack" aria-label="Sổ lỗi sai learner_mistakes">
      <div className="preview-row">
        <h2>Sổ lỗi sai cần khắc phục ({overview.openMistakes.length})</h2>
        <span className="caption muted">Nhảy thẳng tới bài luyện hoặc hỏi Sopi từng lỗi</span>
      </div>

      <ul className="preview-list">
        {overview.openMistakes.map(mistake => {
          const targetHref = mistake.targetLessonId
            ? `/lesson/${mistake.targetLessonId}`
            : `/course/${mistake.courseId}`
          return (
            <li
              key={`${mistake.courseId}:${mistake.questionVersionId}`}
              className="card preview-stack"
            >
              <div className="preview-row">
                <div className="preview-stack">
                  <span className="caption muted">
                    <a href={`/course/${mistake.courseId}`}>{mistake.courseTitle}</a>
                  </span>
                  <h3>{mistake.skillKey} · {mistake.skillName}</h3>
                </div>
                <span className="badge badge-danger">Sai {mistake.occurrenceCount} lần</span>
              </div>

              <p className="caption muted">
                Lần sai gần nhất: {formatDateTime(mistake.lastWrongAt)}
                {mistake.targetLessonTitle ? ` · ${mistake.targetLessonTitle}` : ''}
              </p>

              <div className="preview-chips">
                <a className="btn btn-light btn-sm" href={targetHref}>
                  <Icon name="play" /> Luyện lại ngay
                </a>
                {openTutor && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      openTutor({
                        courseId: mistake.courseId,
                        lessonId: mistake.targetLessonId ?? undefined,
                        questionVersionId: mistake.questionVersionId,
                      })
                    }
                  >
                    Hỏi Sopi về lỗi này
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function ReviewPage({ openTutor }: { openTutor?: (context?: TutorContext) => void }) {
  const [tab, setTab] = useState<ReviewTab>('due')
  const [revision, setRevision] = useState(0)
  const [lastReview, setLastReview] = useState<ReviewSubmitResultDTO | null>(null)
  const [pageNumber, setPageNumber] = useState(1)
  const [dueState, setDueState] = useState<{
    loaded: boolean
    total: number
    cards: ReviewCardDTO[]
    error: string | null
  }>({ loaded: false, cards: [], total: 0, error: null })
  const [olmState, setOlmState] = useState<{
    loaded: boolean
    overview: KnowledgeMapOverview
    error: string | null
  }>({
    loaded: false,
    overview: { courses: [], openMistakes: [] },
    error: null,
  })

  useEffect(() => {
    let cancelled = false
    loadDueReviews(pageNumber, 20)
      .then(page => {
        if (!cancelled) setDueState({ loaded: true, cards: page.data, total: page.meta.total, error: null })
      })
      .catch(error => {
        if (!cancelled) {
          setDueState({
            loaded: true,
            cards: [], total: 0,
            error: error instanceof ApiError ? error.message : 'Chưa tải được danh sách thẻ đến hạn.',
          })
        }
      })

    loadKnowledgeMapOverview()
      .then(overview => {
        if (!cancelled) setOlmState({ loaded: true, overview, error: null })
      })
      .catch(error => {
        if (!cancelled) {
          setOlmState({
            loaded: true,
            overview: { courses: [], openMistakes: [] },
            error: error instanceof ApiError ? error.message : 'Chưa tải được Bản đồ tri thức.',
          })
        }
      })

    return () => { cancelled = true }
  }, [revision, pageNumber])

  const skillCourseMap = new Map<string, string>()
  for (const course of olmState.overview.courses) {
    for (const skill of course.knowledgeMap.skills) {
      skillCourseMap.set(skill.skillId, course.courseId)
    }
  }

  return (
    <section className="preview-stack review-page">
      <header className="preview-row">
        <div>
          <p className="eyebrow">Active Recall · FSRS-6</p>
          <h1 className="page-title">Ôn tập chủ động</h1>
        </div>
        <a className="btn btn-secondary btn-sm" href="/">
          <Icon name="arrowLeft" size={16} /> Trang chủ
        </a>
      </header>

      <div
        className="preview-chips"
        role="tablist"
        aria-label="Chế độ ôn tập"
        onKeyDown={event => {
          const order: ReviewTab[] = ['due', 'olm', 'mistakes']
          const idx = order.indexOf(tab)
          if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
            event.preventDefault()
            const delta = event.key === 'ArrowRight' ? 1 : -1
            const nextIdx = (idx + delta + order.length) % order.length
            setTab(order[nextIdx])
            event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIdx]?.focus()
          }
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'due'}
          className={'btn btn-sm ' + (tab === 'due' ? 'btn-light' : 'btn-secondary')}
          onClick={() => setTab('due')}
        >
          Đến hạn ({dueState.total})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'olm'}
          className={'btn btn-sm ' + (tab === 'olm' ? 'btn-light' : 'btn-secondary')}
          onClick={() => setTab('olm')}
        >
          Bản đồ tri thức
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'mistakes'}
          className={'btn btn-sm ' + (tab === 'mistakes' ? 'btn-light' : 'btn-secondary')}
          onClick={() => setTab('mistakes')}
        >
          Sổ lỗi sai ({olmState.overview.openMistakes.length})
        </button>
      </div>

      {tab === 'due' && (
        <div className="preview-stack">
          {lastReview && <div role="status" className="card preview-stack">
            <strong>{lastReview.correct ? 'Chính xác!' : 'Cần ôn thêm'}</strong>
            {lastReview.mistakeResolved && <span>Đã khắc phục lỗi sai</span>}
            <span>Lần ôn tiếp theo: {formatDateTime(lastReview.nextDueAt)}</span>
          </div>}
          {dueState.total > 20 && <div className="preview-row">
            <button type="button" className="btn btn-secondary" disabled={pageNumber === 1} onClick={() => setPageNumber(pageNumber - 1)}>Trang trước</button>
            <span>Trang {pageNumber} / {Math.ceil(dueState.total / 20)}</span>
            <button type="button" className="btn btn-secondary" disabled={pageNumber * 20 >= dueState.total} onClick={() => setPageNumber(pageNumber + 1)}>Trang sau</button>
          </div>}
          {!dueState.loaded && <p className="muted" role="status">Đang tải thẻ ôn tập FSRS-6…</p>}
          {dueState.error && (
            <div className="card card-wrong preview-stack" role="alert">
              <p>{dueState.error}</p>
              <div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setDueState({ loaded: false, cards: [], total: 0, error: null })
                    setRevision(value => value + 1)
                  }}
                >
                  Thử lại
                </button>
              </div>
            </div>
          )}
          {dueState.loaded && dueState.cards.length > 0 ? (
            <DueReviewDeck
              cards={dueState.cards}
              skillCourseMap={skillCourseMap}
              openTutor={openTutor}
              onReviewed={result => { setLastReview(result); setPageNumber(1); setRevision(value => value + 1) }}
            />
          ) : (
            dueState.loaded && !dueState.error && <><p role="status">Bạn đã ôn hết thẻ đến hạn.</p><SkillReviewFallback /></>
          )}
        </div>
      )}

      {tab === 'olm' && (
        olmState.loaded
          ? olmState.error
            ? (
              <div className="card card-wrong preview-stack" role="alert">
                <p>{olmState.error}</p>
                <div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setOlmState({ loaded: false, overview: { courses: [], openMistakes: [] }, error: null })
                      setRevision(value => value + 1)
                    }}
                  >
                    Thử lại
                  </button>
                </div>
              </div>
            )
            : <KnowledgeMapView overview={olmState.overview} />
          : <p className="muted" role="status">Đang tải Bản đồ tri thức…</p>
      )}

      {tab === 'mistakes' && (
        olmState.loaded
          ? olmState.error
            ? (
              <div className="card card-wrong preview-stack" role="alert">
                <p>{olmState.error}</p>
                <div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setOlmState({ loaded: false, overview: { courses: [], openMistakes: [] }, error: null })
                      setRevision(value => value + 1)
                    }}
                  >
                    Thử lại
                  </button>
                </div>
              </div>
            )
            : <MistakesBookView overview={olmState.overview} openTutor={openTutor} />
          : <p className="muted" role="status">Đang tải Sổ lỗi sai…</p>
      )}
    </section>
  )
}
