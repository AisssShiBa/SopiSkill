import { useState } from 'react'
import type { QuestionPublicDTO, SubmitAttemptResult } from '@sopiskill/shared'
import { ApiError } from '../../shared/api/client'
import { generateIdempotencyKey, submitQuestionAttempt } from './api'

type QuestionSubmissionState = {
  selectedOptionId: string
  idempotencyKey: string
  submitting: boolean
  result: SubmitAttemptResult | null
  lastReplayStatus: 'created' | 'replayed' | null
  errorMessage: string | null
  outdatedVersion: boolean
}

function createInitialState(): QuestionSubmissionState {
  return {
    selectedOptionId: '',
    idempotencyKey: generateIdempotencyKey(),
    submitting: false,
    result: null,
    lastReplayStatus: null,
    errorMessage: null,
    outdatedVersion: false,
  }
}

export function LessonQuizSection({
  questions,
  onSubmitted,
  onReloadQuestions,
}: {
  questions: readonly QuestionPublicDTO[]
  onSubmitted: () => Promise<void> | void
  onReloadQuestions: () => void
}) {
  const [states, setStates] = useState<Record<string, QuestionSubmissionState>>({})

  function getState(questionId: string): QuestionSubmissionState {
    return states[questionId] ?? createInitialState()
  }

  function updateState(questionId: string, updater: (prev: QuestionSubmissionState) => QuestionSubmissionState) {
    setStates(prev => {
      const current = prev[questionId] ?? createInitialState()
      return { ...prev, [questionId]: updater(current) }
    })
  }

  function handleSelectOption(questionId: string, optionId: string) {
    updateState(questionId, current => {
      const shouldRotateKey =
        current.result !== null ||
        current.outdatedVersion ||
        current.errorMessage !== null
      return {
        ...current,
        selectedOptionId: optionId,
        idempotencyKey: shouldRotateKey ? generateIdempotencyKey() : current.idempotencyKey,
        result: null,
        lastReplayStatus: null,
        errorMessage: null,
        outdatedVersion: false,
      }
    })
  }

  function handleResetAttempt(questionId: string) {
    setStates(prev => ({ ...prev, [questionId]: createInitialState() }))
  }

  async function handleSubmit(question: QuestionPublicDTO, currentKey?: string) {
    const current = getState(question.id)
    if (!current.selectedOptionId || current.submitting) return

    const idempotencyKey = currentKey ?? current.idempotencyKey
    updateState(question.id, state => ({
      ...state,
      idempotencyKey,
      submitting: true,
      errorMessage: null,
      outdatedVersion: false,
    }))

    try {
      const hadResultBefore = current.result !== null
      const result = await submitQuestionAttempt(
        question.id,
        {
          questionVersionId: question.questionVersionId,
          selectedOptionId: current.selectedOptionId,
        },
        idempotencyKey,
      )
      updateState(question.id, state => ({
        ...state,
        submitting: false,
        result,
        lastReplayStatus: hadResultBefore ? 'replayed' : 'created',
        errorMessage: null,
      }))
      await onSubmitted()
    } catch (error) {
      if (error instanceof ApiError) {
        updateState(question.id, state => ({
          ...state,
          submitting: false,
          errorMessage: `${error.code}: ${error.message}`,
          outdatedVersion: error.code === 'QUESTION_VERSION_OUTDATED',
        }))
        return
      }
      updateState(question.id, state => ({
        ...state,
        submitting: false,
        errorMessage: 'Không thể gửi câu trả lời. Bạn có thể bấm Gửi lại với cùng khóa Idempotency-Key.',
      }))
    }
  }

  if (questions.length === 0) {
    return (
      <section className="card preview-stack">
        <h2>Câu hỏi kiểm tra (QUIZ-01)</h2>
        <p className="muted">Bài học này chưa có câu hỏi kiểm tra.</p>
      </section>
    )
  }

  return (
    <section className="preview-stack" aria-label="Câu hỏi kiểm tra">
      <div className="preview-row">
        <h2>Câu hỏi kiểm tra ({questions.length})</h2>
        <span className="caption muted">Chấm điểm phía máy chủ · Idempotency-Key</span>
      </div>

      {questions.map((question, index) => {
        const state = getState(question.id)
        const correctOption = question.type === 'single_choice'
          ? question.options.find(option => option.id === state.result?.correctOptionId)
          : undefined
        const hasResult = state.result !== null
        return (
          <article key={question.id} className="card preview-stack">
            <div className="preview-row">
              <span className="eyebrow">Câu {index + 1} · v{question.versionNumber}</span>
              <span className="caption muted">Key: {state.idempotencyKey.slice(0, 8)}…</span>
            </div>
            <h3>{question.prompt}</h3>

            {question.type !== 'single_choice' ? (
              <p className="muted">Loại câu hỏi mới sẽ được hỗ trợ sau W8-BE-MULTI-GEN.</p>
            ) : (
            <fieldset className="preview-options" disabled={state.submitting}>
              <legend className="sr-only">Chọn đáp án cho câu {index + 1}</legend>
              {question.options.map(option => {
                const selected = state.selectedOptionId === option.id
                return (
                  <label
                    key={option.id}
                    className={'card preview-option' + (selected ? ' is-selected' : '')}
                  >
                    <input
                      type="radio"
                      name={`question-${question.id}`}
                      checked={selected}
                      onChange={() => handleSelectOption(question.id, option.id)}
                    />
                    <span>{option.text}</span>
                  </label>
                )
              })}
            </fieldset>
            )}

            <div className="preview-chips">
              <button
                type="button"
                className="btn btn-light"
                disabled={!state.selectedOptionId || state.submitting || hasResult}
                onClick={() => { void handleSubmit(question) }}
              >
                {state.submitting ? 'Đang chấm…' : 'Nộp đáp án'}
              </button>

              {hasResult && (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={state.submitting}
                    onClick={() => { void handleSubmit(question, state.idempotencyKey) }}
                  >
                    Gửi lại cùng khóa
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={state.submitting}
                    onClick={() => handleResetAttempt(question.id)}
                  >
                    Làm lại (lượt mới)
                  </button>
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

            {state.errorMessage && (
              <p className="card card-wrong" role="alert">{state.errorMessage}</p>
            )}

            {state.result && (
              <div
                role="status"
                className={'card preview-stack ' + (state.result.isCorrect ? 'card-correct' : 'card-wrong')}
              >
                <div className="preview-row">
                  <strong>{state.result.isCorrect ? 'Chính xác!' : 'Chưa chính xác'}</strong>
                  <span className="pill">
                    {state.result.skill.skillKey} · {state.result.skill.name}
                  </span>
                </div>
                <p>{state.result.feedback}</p>
                {state.result.correctOptionId && <p><strong>Đáp án đúng</strong>{' · '}
                  {state.result.correctOptionId}
                  {correctOption && ' — ' + correctOption.text}
                </p>}
                {state.result.explanation && <div><strong>Giải thích</strong><p>{state.result.explanation}</p></div>}
                <p className="caption muted">
                  Mã lượt nộp: {state.result.attemptId}
                  {state.lastReplayStatus === 'replayed'
                    ? ' · Đã trả lại kết quả cũ (idempotent replay, không ghi trùng)'
                    : ''}
                </p>
              </div>
            )}
          </article>
        )
      })}
    </section>
  )
}

