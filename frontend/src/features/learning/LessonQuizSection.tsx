import { useEffect, useState } from 'react'
import type { QuestionPublicDTO, SubmitAttemptResult } from '@sopiskill/shared'
import { ApiError } from '../../shared/api/client'
import { Progress } from '../../shared/ui/primitives'
import { getOfflineDriver, isLikelyNetworkError } from '../../shared/offline/offlineDb'
import {
  enqueueOfflineQuizAttempt,
  OFFLINE_QUEUE_UPDATED_EVENT,
  syncOfflineQuizQueue,
  type SyncedQuizAttemptEventDetail,
} from '../../shared/offline/quizOfflineQueue'
import { generateIdempotencyKey, submitQuestionAttempt } from './api'
import {
  buildQuizAttemptPayload,
  createInitialAnswerDraft,
  formatCorrectAnswerLines,
  isQuizDraftReady,
  QUESTION_TYPE_LABELS,
  type QuizAnswerDraft,
} from './quizSubmission'

type QuestionSubmissionState = {
  draft: QuizAnswerDraft
  idempotencyKey: string
  attemptCount: number
  startedAt: number
  submitting: boolean
  queuedOffline: boolean
  result: SubmitAttemptResult | null
  lastReplayStatus: 'created' | 'replayed' | null
  errorMessage: string | null
  outdatedVersion: boolean
}

function createInitialState(question?: QuestionPublicDTO, attemptCount = 0): QuestionSubmissionState {
  return {
    draft: createInitialAnswerDraft(question),
    idempotencyKey: generateIdempotencyKey(),
    attemptCount,
    startedAt: Date.now(),
    submitting: false,
    queuedOffline: false,
    result: null,
    lastReplayStatus: null,
    errorMessage: null,
    outdatedVersion: false,
  }
}

export function LessonQuizSection({
  lessonId,
  questions,
  onSubmitted,
  onReloadQuestions,
  onAskSopi,
}: {
  lessonId?: string
  questions: readonly QuestionPublicDTO[]
  onSubmitted: () => Promise<void> | void
  onReloadQuestions: () => void
  onAskSopi?: (questionVersionId: string) => void
}) {
  const [states, setStates] = useState<Record<string, QuestionSubmissionState>>({})
  const [defaultStartedAt] = useState(() => Date.now())

  useEffect(() => {
    const handleQueueUpdated = (event: Event) => {
      const custom = event as CustomEvent<{ syncedResults?: SyncedQuizAttemptEventDetail[] }>
      const synced = custom.detail?.syncedResults
      if (!synced || synced.length === 0) return

      const matched = synced.filter(entry =>
        questions.some(q => q.id === entry.questionId && q.questionVersionId === entry.result.questionVersionId)
        && states[entry.questionId]?.idempotencyKey === entry.idempotencyKey)
      if (!matched.length) return
      setStates(prev => {
        const next = { ...prev }
        for (const entry of matched) {
          const current = next[entry.questionId]
          if (!current) continue
          next[entry.questionId] = {
            ...current,
            submitting: false,
            queuedOffline: false,
            attemptCount: entry.result.attemptNumber ?? current.attemptCount + 1,
            result: entry.result,
            lastReplayStatus: 'created',
            errorMessage: null,
          }
        }
        return next
      })
      void onSubmitted()
    }

    window.addEventListener(OFFLINE_QUEUE_UPDATED_EVENT, handleQueueUpdated)
    return () => window.removeEventListener(OFFLINE_QUEUE_UPDATED_EVENT, handleQueueUpdated)
  }, [onSubmitted, questions, states])

  function getState(question: QuestionPublicDTO): QuestionSubmissionState {
    return states[question.id] ?? {
      ...createInitialState(question),
      startedAt: defaultStartedAt,
    }
  }

  function updateState(
    question: QuestionPublicDTO,
    updater: (prev: QuestionSubmissionState) => QuestionSubmissionState,
  ) {
    setStates(prev => {
      const current = prev[question.id] ?? {
        ...createInitialState(question),
        startedAt: defaultStartedAt,
      }
      return { ...prev, [question.id]: updater(current) }
    })
  }

  function updateDraft(
    question: QuestionPublicDTO,
    draftUpdater: (draft: QuizAnswerDraft) => QuizAnswerDraft,
  ) {
    updateState(question, current => {
      const shouldRotateKey =
        current.result !== null ||
        current.outdatedVersion ||
        current.errorMessage !== null
      return {
        ...current,
        draft: draftUpdater(current.draft),
        idempotencyKey: shouldRotateKey ? generateIdempotencyKey() : current.idempotencyKey,
        queuedOffline: false,
        result: null,
        lastReplayStatus: null,
        errorMessage: null,
        outdatedVersion: false,
      }
    })
  }

  function handleResetAttempt(question: QuestionPublicDTO, keepTryProgress = false) {
    setStates(prev => {
      const prevCount = prev[question.id]?.attemptCount ?? 0
      return {
        ...prev,
        [question.id]: createInitialState(question, keepTryProgress ? prevCount : 0),
      }
    })
  }

  async function handleSubmit(question: QuestionPublicDTO, currentKey?: string) {
    const driver = getOfflineDriver()
    const current = getState(question)
    if (current.submitting) return

    const durationMs = Math.max(0, Math.min(3_600_000, Math.round(Date.now() - current.startedAt)))
    const validated = buildQuizAttemptPayload(question, current.draft, {
      durationMs,
      hintMode: 'two_try',
    })
    if (!validated.ok) {
      updateState(question, state => ({ ...state, errorMessage: validated.error }))
      return
    }

    const idempotencyKey = currentKey ?? current.idempotencyKey
    updateState(question, state => ({
      ...state,
      idempotencyKey,
      submitting: true,
      errorMessage: null,
      outdatedVersion: false,
    }))

    try {
      const hadResultBefore = current.result !== null
      const result = await submitQuestionAttempt(question.id, validated.payload, idempotencyKey)
      updateState(question, state => ({
        ...state,
        submitting: false,
        queuedOffline: false,
        attemptCount: hadResultBefore
          ? state.attemptCount
          : (result.attemptNumber ?? state.attemptCount + 1),
        result,
        lastReplayStatus: hadResultBefore ? 'replayed' : 'created',
        errorMessage: null,
      }))
      await onSubmitted()
    } catch (error) {
      if (error instanceof ApiError) {
        updateState(question, state => ({
          ...state,
          submitting: false,
          queuedOffline: false,
          errorMessage: `${error.code}: ${error.message}`,
          outdatedVersion: error.code === 'QUESTION_VERSION_OUTDATED',
        }))
        return
      }
      if (driver !== getOfflineDriver()) return
      if (isLikelyNetworkError(error)) {
        await enqueueOfflineQuizAttempt({
          questionId: question.id,
          lessonId,
          payload: validated.payload,
          idempotencyKey,
        })
        updateState(question, state => ({
          ...state,
          submitting: false,
          queuedOffline: true,
          errorMessage: null,
        }))
        return
      }
      updateState(question, state => ({
        ...state,
        submitting: false,
        errorMessage: 'Không thể gửi câu trả lời. Bạn có thể bấm Gửi lại với cùng khóa Idempotency-Key.',
      }))
    }
  }

  const [activeIndex, setActiveIndex] = useState(0)

  if (questions.length === 0) {
    return (
      <section className="card preview-stack">
        <h2>Câu hỏi kiểm tra</h2>
        <p className="muted">Bài học này chưa có câu hỏi kiểm tra.</p>
      </section>
    )
  }

  const safeIndex = Math.min(activeIndex, questions.length - 1)
  const visibleQuestions = [{ question: questions[safeIndex], index: safeIndex }]

  return (
    <section className="preview-stack" aria-label="Câu hỏi kiểm tra">
      <div className="preview-row">
        <h2>Câu hỏi kiểm tra ({safeIndex + 1}/{questions.length})</h2>
        <span className="pill">{Math.round(((safeIndex + 1) / questions.length) * 100)}%</span>
      </div>
      <Progress
        value={Math.round(((safeIndex + 1) / questions.length) * 100)}
        label="Tiến độ câu hỏi kiểm tra"
      />

      {visibleQuestions.map(({ question, index }) => {
        const state = getState(question)
        const hasResult = state.result !== null
        const readyToSubmit = isQuizDraftReady(question, state.draft)
        const effectiveAttemptNumber = state.result?.attemptNumber ?? state.attemptCount
        const shouldRevealAnswer = state.result
          ? state.result.solutionRevealed !== undefined
            ? state.result.solutionRevealed
            : state.result.isCorrect || effectiveAttemptNumber >= 2
          : false
        const isFirstWrongHint = Boolean(state.result && !state.result.isCorrect && !shouldRevealAnswer)
        const answerLines = state.result && shouldRevealAnswer
          ? formatCorrectAnswerLines(question, state.result)
          : []

        return (
          <article key={question.id} className="card preview-stack">
            <div className="preview-row">
              <div className="preview-chips">
                <span className="eyebrow">Câu {index + 1} · v{question.versionNumber}</span>
                <span className="pill">{QUESTION_TYPE_LABELS[question.type]}</span>
                {effectiveAttemptNumber > 0 && (
                  <span className="pill">Lần thử {Math.min(effectiveAttemptNumber, 2)}/2</span>
                )}
              </div>
            </div>
            <h3>{question.prompt}</h3>

            {question.type === 'single_choice' && (
              <fieldset className="preview-options" disabled={state.submitting}>
                <legend className="sr-only">Chọn đáp án cho câu {index + 1}</legend>
                {question.options.map((option, optIdx) => {
                  const selected = state.draft.selectedOptionId === option.id
                  const letter = String.fromCharCode(65 + optIdx)
                  const gradedClass =
                    selected && state.result
                      ? state.result.isCorrect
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
                        name={`question-${question.id}`}
                        checked={selected}
                        onChange={() =>
                          updateDraft(question, draft => ({ ...draft, selectedOptionId: option.id }))
                        }
                      />
                      <span className="option-letter" aria-hidden="true">{letter}</span>
                      <span>{option.text}</span>
                    </label>
                  )
                })}
              </fieldset>
            )}

            {question.type === 'blank' && (
              <fieldset className="preview-stack" disabled={state.submitting}>
                <legend className="sr-only">Điền chỗ trống cho câu {index + 1}</legend>
                {question.promptPayload.template !== question.prompt && (
                  <p className="course-copy">{question.promptPayload.template}</p>
                )}
                <div className="preview-stack">
                  {Array.from({ length: question.promptPayload.blankCount }, (_, blankIndex) => (
                    <label key={blankIndex} className="field">
                      Chỗ trống {blankIndex + 1}
                      <input
                        className="input"
                        type="text"
                        maxLength={500}
                        placeholder={`Nhập đáp án cho chỗ trống ${blankIndex + 1}…`}
                        value={state.draft.blankValues[blankIndex] ?? ''}
                        onChange={event => {
                          const nextValue = event.target.value
                          updateDraft(question, draft => {
                            const nextValues = Array.from(
                              { length: question.promptPayload.blankCount },
                              (_, i) => (i === blankIndex ? nextValue : (draft.blankValues[i] ?? '')),
                            )
                            return { ...draft, blankValues: nextValues }
                          })
                        }}
                      />
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            {question.type === 'short' && (
              <fieldset className="preview-stack" disabled={state.submitting}>
                <legend className="sr-only">Trả lời ngắn cho câu {index + 1}</legend>
                <label className="field">
                  Câu trả lời của bạn
                  <textarea
                    className="input"
                    rows={3}
                    maxLength={question.promptPayload.maxLength}
                    placeholder="Nhập câu trả lời ngắn gọn…"
                    value={state.draft.shortText}
                    onChange={event => {
                      const nextText = event.target.value
                      updateDraft(question, draft => ({ ...draft, shortText: nextText }))
                    }}
                  />
                </label>
                <span className="caption muted">
                  {state.draft.shortText.trim().length}/{question.promptPayload.maxLength} ký tự
                </span>
              </fieldset>
            )}

            {question.type === 'match' && (
              <fieldset className="preview-stack" disabled={state.submitting}>
                <legend className="sr-only">Ghép cặp cho câu {index + 1}</legend>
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
                          updateDraft(question, draft => ({
                            ...draft,
                            matchPairs: { ...draft.matchPairs, [leftItem.id]: rightId },
                          }))
                        }}
                      >
                        <option value="">-- Chọn mục tương ứng --</option>
                        {question.promptPayload.right.map(rightItem => (
                          <option key={rightItem.id} value={rightItem.id}>
                            {rightItem.text}
                          </option>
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
                disabled={!readyToSubmit || state.submitting || hasResult}
                onClick={() => { void handleSubmit(question) }}
              >
                {state.submitting ? 'Đang chấm…' : 'Nộp đáp án'}
              </button>

              {onAskSopi && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onAskSopi(question.questionVersionId)}
                >
                  Hỏi Sopi về câu này
                </button>
              )}

              {hasResult && (
                <>
                  {isFirstWrongHint ? (
                    <button
                      type="button"
                      className="btn btn-light btn-sm"
                      disabled={state.submitting}
                      onClick={() => handleResetAttempt(question, true)}
                    >
                      Thử lại (lần 2)
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={state.submitting}
                      onClick={() => handleResetAttempt(question, false)}
                    >
                      Làm lại (lượt mới)
                    </button>
                  )}
                </>
              )}

              {state.outdatedVersion && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={onReloadQuestions}
                >
                  Tải lại câu hỏi
                </button>
              )}
            </div>

            {state.queuedOffline && (
              <div className="card quiz-hint-card preview-stack" role="status" data-testid="quiz-offline-queued">
                <div className="preview-row">
                  <strong>Đã lưu vào hàng đợi offline</strong>
                  <span className="pill">Giữ nguyên Idempotency-Key</span>
                </div>
                <p className="caption muted">
                  Câu trả lời của bạn đã được lưu an toàn trong IndexedDB và sẽ tự động đồng bộ ngay khi có kết nối mạng.
                </p>
                <div className="preview-chips">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => { void syncOfflineQuizQueue(submitQuestionAttempt) }}
                  >
                    Đồng bộ ngay
                  </button>
                </div>
              </div>
            )}

            {state.errorMessage && (
              <p className="card card-wrong" role="alert">{state.errorMessage}</p>
            )}

            {state.result && (
              <div
                role="status"
                className={
                  'card preview-stack ' +
                  (state.result.isCorrect
                    ? 'card-correct'
                    : isFirstWrongHint
                      ? 'quiz-hint-card'
                      : 'card-wrong')
                }
              >
                <div className="preview-row">
                  <strong>
                    {state.result.isCorrect
                      ? 'Chính xác!'
                      : isFirstWrongHint
                        ? 'Gợi ý chẩn đoán (Lần thử 1/2)'
                        : 'Chưa chính xác (Lần thử 2/2 — Đã mở đáp án)'}
                  </strong>
                  <div className="preview-chips">
                    {state.result.misconceptionCode && (
                      <span className="badge badge-danger">{state.result.misconceptionCode}</span>
                    )}
                    <span className="pill">
                      {state.result.skill.skillKey} · {state.result.skill.name}
                    </span>
                  </div>
                </div>
                <p>{state.result.feedback}</p>
                {isFirstWrongHint && (
                  <p className="caption muted">
                    Đáp án chuẩn được giữ kín ở lần thử đầu. Hãy xem gợi ý trên rồi bấm «Thử lại (lần 2)» hoặc «Hỏi Sopi về câu này».
                  </p>
                )}
                {!state.result.isCorrect && (
                  <p className="caption muted">
                    Câu hỏi này đã được ghi nhận vào <a href="/review">Sổ lỗi sai</a> để bạn ôn lại theo lịch FSRS-6.
                  </p>
                )}
                {shouldRevealAnswer && answerLines.length === 1 && (
                  <p>
                    <strong>{question.type === 'single_choice' ? 'Đáp án đúng' : 'Đáp án chuẩn'}</strong>
                    {' · '}
                    {answerLines[0]}
                  </p>
                )}
                {shouldRevealAnswer && answerLines.length > 1 && (
                  <div className="preview-stack">
                    <strong>Đáp án chuẩn</strong>
                    <ul className="preview-list">
                      {answerLines.map((line, lineIndex) => (
                        <li key={lineIndex}>{line}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {shouldRevealAnswer && state.result.keyPointChecks && state.result.keyPointChecks.length > 0 && (
                  <div className="preview-stack">
                    <strong>Ý cốt lõi đã kiểm tra</strong>
                    <ul className="preview-list">
                      {state.result.keyPointChecks.map((check, checkIndex) => (
                        <li key={checkIndex}>
                          {check.matched ? '✓ ' : '✗ '}{check.label}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {shouldRevealAnswer && state.result.explanation && (
                  <div>
                    <strong>Giải thích</strong>
                    <p>{state.result.explanation}</p>
                  </div>
                )}
                {state.lastReplayStatus === 'replayed' && (
                  <p className="caption muted">
                    Đã trả lại kết quả cũ (idempotent replay, không ghi trùng)
                  </p>
                )}
              </div>
            )}
          </article>
        )
      })}

      <div className="preview-row" style={{ marginTop: 'var(--space-sm)' }}>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={safeIndex === 0}
          onClick={() => setActiveIndex(i => Math.max(0, i - 1))}
        >
          ← Câu trước
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={safeIndex >= questions.length - 1}
          onClick={() => setActiveIndex(i => Math.min(questions.length - 1, i + 1))}
        >
          Câu tiếp theo →
        </button>
      </div>
    </section>
  )
}
