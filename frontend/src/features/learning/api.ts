import {
  courseSkillGraphResponseSchema,
  learnerStateResponseSchema,
  nextActionResponseSchema,
  questionListResponseSchema,
  submitAttemptRequestSchema,
  submitAttemptResponseSchema,
  optionPublicSchema,
  type CourseSkillGraphDTO,
  type LearnerStateDTO,
  type PolicyDecisionDTO,
  type QuestionPublicDTO,
  type SubmitAttemptRequest,
} from '@sopiskill/shared'
import { ApiError, request } from '../../shared/api/client'

export type CourseAdaptiveOverview = {
  skillGraph: CourseSkillGraphDTO | null
  mappingNotice: string | null
  learnerState: LearnerStateDTO
  nextAction: PolicyDecisionDTO | null
}

/** Tạo khóa Idempotency-Key (UUID v4) cho một lượt nộp Quiz mới. */
export function generateIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  globalThis.crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export async function loadCourseSkillGraph(courseId: string): Promise<CourseSkillGraphDTO> {
  const { data } = await request(
    `/courses/${encodeURIComponent(courseId)}/skills`,
    courseSkillGraphResponseSchema,
    { auth: true },
  )
  return data
}

export async function loadLessonQuestions(lessonId: string): Promise<QuestionPublicDTO[]> {
  const { data } = await request(
    `/lessons/${encodeURIComponent(lessonId)}/questions`,
    questionListResponseSchema,
    { auth: true },
  )
  return data
}

// QUIZ-02 trên main vẫn trả kết quả cũ trong lúc triển khai W6-AUTH-SYNC.
const gradedResult = submitAttemptResponseSchema.shape.data
const gradedResponse = submitAttemptResponseSchema.extend({
  data: gradedResult.extend({
    correctOptionId: optionPublicSchema.shape.id.optional(),
    explanation: gradedResult.shape.feedback.nullish(),
  }),
})

export type GradedAttempt = ReturnType<typeof gradedResponse.parse>['data']

export async function submitQuestionAttempt(
  questionId: string,
  input: SubmitAttemptRequest,
  idempotencyKey: string,
) {
  const parsedBody = submitAttemptRequestSchema.parse(input)
  const { data } = await request(
    `/questions/${encodeURIComponent(questionId)}/attempts`,
    gradedResponse,
    {
      method: 'POST',
      auth: true,
      idempotencyKey,
      body: parsedBody,
    },
  )
  return data
}

export async function loadLearnerState(courseId: string): Promise<LearnerStateDTO> {
  const { data } = await request(
    `/courses/${encodeURIComponent(courseId)}/learner-state`,
    learnerStateResponseSchema,
    { auth: true },
  )
  return data
}

export async function loadNextAction(courseId: string): Promise<PolicyDecisionDTO | null> {
  const { data } = await request(
    `/courses/${encodeURIComponent(courseId)}/next-action`,
    nextActionResponseSchema,
    { auth: true },
  )
  return data
}

export async function loadCourseAdaptiveOverview(courseId: string): Promise<CourseAdaptiveOverview> {
  const [graphResult, learnerState, nextAction] = await Promise.all([
    loadCourseSkillGraph(courseId)
      .then(skillGraph => ({ skillGraph, mappingNotice: null as string | null }))
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 409) {
          return { skillGraph: null, mappingNotice: error.message }
        }
        throw error
      }),
    loadLearnerState(courseId),
    loadNextAction(courseId),
  ])

  return {
    skillGraph: graphResult.skillGraph,
    mappingNotice: graphResult.mappingNotice,
    learnerState,
    nextAction,
  }
}

