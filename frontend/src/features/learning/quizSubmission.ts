import {
  submitAttemptRequestSchema,
  type QuestionPublicDTO,
  type SubmitAttemptRequest,
  type SubmitAttemptResult,
} from '@sopiskill/shared'

export type QuizAnswerDraft = {
  selectedOptionId: string
  blankValues: string[]
  shortText: string
  matchPairs: Record<string, string>
}

export const QUESTION_TYPE_LABELS: Record<QuestionPublicDTO['type'], string> = {
  single_choice: 'Trắc nghiệm',
  blank: 'Điền khuyết',
  short: 'Trả lời ngắn',
  match: 'Ghép cặp',
}

export function createInitialAnswerDraft(question?: QuestionPublicDTO): QuizAnswerDraft {
  return {
    selectedOptionId: '',
    blankValues:
      question?.type === 'blank'
        ? Array.from({ length: question.promptPayload.blankCount }, () => '')
        : [],
    shortText: '',
    matchPairs: {},
  }
}

export type ValidationOutcome =
  | { ok: true; payload: SubmitAttemptRequest }
  | { ok: false; error: string }

/**
 * Kiểm tra đầu vào phía client và dựng payload QUIZ-02 đúng hợp đồng @sopiskill/shared.
 */
export function buildQuizAttemptPayload(
  question: QuestionPublicDTO,
  draft: QuizAnswerDraft,
): ValidationOutcome {
  let candidate: SubmitAttemptRequest

  if (question.type === 'single_choice') {
    if (!draft.selectedOptionId) {
      return { ok: false, error: 'Vui lòng chọn một đáp án trước khi nộp.' }
    }
    candidate = {
      questionVersionId: question.questionVersionId,
      selectedOptionId: draft.selectedOptionId,
    }
  } else if (question.type === 'blank') {
    const expectedCount = question.promptPayload.blankCount
    const values = Array.from({ length: expectedCount }, (_, index) => (draft.blankValues[index] ?? '').trim())
    if (values.some(value => value.length === 0)) {
      return { ok: false, error: `Vui lòng điền đầy đủ ${expectedCount} chỗ trống trước khi nộp.` }
    }
    if (values.some(value => value.length > 500)) {
      return { ok: false, error: 'Mỗi chỗ trống tối đa 500 ký tự.' }
    }
    candidate = {
      questionVersionId: question.questionVersionId,
      answer: { type: 'blank', values },
    }
  } else if (question.type === 'short') {
    const trimmed = draft.shortText.trim()
    if (!trimmed) {
      return { ok: false, error: 'Vui lòng nhập câu trả lời ngắn trước khi nộp.' }
    }
    if (trimmed.length > question.promptPayload.maxLength) {
      return {
        ok: false,
        error: `Câu trả lời vượt quá giới hạn ${question.promptPayload.maxLength} ký tự.`,
      }
    }
    candidate = {
      questionVersionId: question.questionVersionId,
      answer: { type: 'short', text: trimmed },
    }
  } else {
    const leftItems = question.promptPayload.left
    const pairs = leftItems.map(item => ({
      leftId: item.id,
      rightId: draft.matchPairs[item.id] ?? '',
    }))
    if (pairs.some(pair => !pair.rightId)) {
      return { ok: false, error: 'Vui lòng ghép đủ tất cả các mục trước khi nộp.' }
    }
    candidate = {
      questionVersionId: question.questionVersionId,
      answer: { type: 'match', pairs },
    }
  }

  const parsed = submitAttemptRequestSchema.safeParse(candidate)
  if (!parsed.success) {
    return { ok: false, error: 'Dữ liệu câu trả lời chưa hợp lệ. Vui lòng kiểm tra lại.' }
  }
  return { ok: true, payload: parsed.data }
}

export function isQuizDraftReady(question: QuestionPublicDTO, draft: QuizAnswerDraft): boolean {
  return buildQuizAttemptPayload(question, draft).ok
}

export function formatCorrectAnswerLines(
  question: QuestionPublicDTO,
  result: SubmitAttemptResult,
): string[] {
  if (question.type === 'single_choice' && result.correctOptionId) {
    const option = question.options.find(item => item.id === result.correctOptionId)
    return [option ? `${result.correctOptionId} — ${option.text}` : result.correctOptionId]
  }

  const answer = result.correctAnswer
  if (!answer) return []

  if (answer.type === 'blank') {
    return answer.answers.map((accepted, index) => `Chỗ trống ${index + 1}: ${accepted.join(' / ')}`)
  }
  if (answer.type === 'short') {
    return [answer.text]
  }
  if (answer.type === 'match') {
    const leftMap = question.type === 'match'
      ? new Map(question.promptPayload.left.map(item => [item.id, item.text]))
      : new Map<string, string>()
    const rightMap = question.type === 'match'
      ? new Map(question.promptPayload.right.map(item => [item.id, item.text]))
      : new Map<string, string>()
    return answer.pairs.map(pair => {
      const leftText = leftMap.get(pair.leftId) ?? pair.leftId
      const rightText = rightMap.get(pair.rightId) ?? pair.rightId
      return `${leftText} → ${rightText}`
    })
  }
  return []
}
