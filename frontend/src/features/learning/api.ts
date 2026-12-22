import * as z from 'zod'
import {
  courseSkillGraphResponseSchema,
  dataResponseSchema,
  learnerStateResponseSchema,
  nextActionResponseSchema,
  questionListResponseSchema,
  submitAttemptRequestSchema,
  submitAttemptResultSchema,
  type CourseSkillGraphDTO,
  type LearnerStateDTO,
  type PolicyDecisionDTO,
  type QuestionPublicDTO,
  type SubmitAttemptRequest,
} from '@sopiskill/shared'
import { listCourses, listLessons } from '../courses/api'
import { ApiError, request } from '../../shared/api/client'
import { buildSkillDisplayList, findLessonForSkill } from './adaptiveDisplay'

export type ReviewSkillStatus = 'needs_review' | 'learning' | 'insufficient_data'

export type ReviewSkillItem = {
  courseId: string
  courseTitle: string
  skillId: string
  skillKey: string
  skillName: string
  status: ReviewSkillStatus
  updatedAt: string
  targetLessonId: string | null
  targetLessonTitle: string | null
  targetLessonPosition: number | null
  recommendedAction: PolicyDecisionDTO | null
}

export type ReviewOverview = {
  totalCourses: number
  totalSkills: number
  proficientCount: number
  items: ReviewSkillItem[]
}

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

const keyPointCheckSchema = z.strictObject({
  label: z.string().min(1),
  matched: z.boolean(),
})

const wave1SubmitAttemptResultSchema = submitAttemptResultSchema.safeExtend({
  attemptNumber: z.number().int().min(1).optional(),
  solutionRevealed: z.boolean().optional(),
  misconceptionCode: z.string().min(1).nullable().optional(),
  keyPointChecks: z.array(keyPointCheckSchema).optional(),
})

const wave1SubmitAttemptResponseSchema = dataResponseSchema(wave1SubmitAttemptResultSchema)

export type Wave1SubmitAttemptResult = z.infer<typeof wave1SubmitAttemptResultSchema>

export async function submitQuestionAttempt(
  questionId: string,
  input: SubmitAttemptRequest,
  idempotencyKey: string,
): Promise<Wave1SubmitAttemptResult> {
  const parsedBody = submitAttemptRequestSchema.parse(input)
  const { data } = await request(
    `/questions/${encodeURIComponent(questionId)}/attempts`,
    wave1SubmitAttemptResponseSchema,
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

const REVIEW_STATUS_ORDER: Record<ReviewSkillStatus, number> = {
  needs_review: 0,
  learning: 1,
  insufficient_data: 2,
}

export async function loadReviewOverview(): Promise<ReviewOverview> {
  const { data: courses } = await listCourses(1)
  const eligibleCourses = courses.filter(
    course => course.status !== 'generating' && course.status !== 'failed' && course.status !== 'archived',
  )

  const courseResults = await Promise.allSettled(
    eligibleCourses.map(async course => {
      const [learnerState, nextAction, lessons] = await Promise.all([
        loadLearnerState(course.id),
        loadNextAction(course.id),
        listLessons(course.id),
      ])
      return { course, learnerState, nextAction, lessons }
    }),
  )

  let totalSkills = 0
  let proficientCount = 0
  const items: ReviewSkillItem[] = []

  for (const settled of courseResults) {
    if (settled.status !== 'fulfilled') continue
    const { course, learnerState, nextAction, lessons } = settled.value
    const skillNodes = buildSkillDisplayList(null, learnerState)
    const resumeLesson = course.resumeLessonId
      ? lessons.find(lesson => lesson.id === course.resumeLessonId) ?? null
      : null

    for (const skill of learnerState.skills) {
      totalSkills += 1
      if (skill.status === 'proficient') {
        proficientCount += 1
        continue
      }

      const matchedNode = skillNodes.find(node => node.skillId === skill.skillId) ?? null
      const targetLesson =
        findLessonForSkill(matchedNode, skillNodes, lessons) ??
        resumeLesson ??
        lessons[0] ??
        null

      items.push({
        courseId: course.id,
        courseTitle: course.title,
        skillId: skill.skillId,
        skillKey: skill.skillKey,
        skillName: skill.name,
        status: skill.status,
        updatedAt: skill.updatedAt,
        targetLessonId: targetLesson?.id ?? null,
        targetLessonTitle: targetLesson?.title ?? null,
        targetLessonPosition: targetLesson?.position ?? null,
        recommendedAction: nextAction?.targetSkillId === skill.skillId ? nextAction : null,
      })
    }
  }

  items.sort((a, b) => {
    const statusDiff = REVIEW_STATUS_ORDER[a.status] - REVIEW_STATUS_ORDER[b.status]
    if (statusDiff !== 0) return statusDiff
    const aRec = a.recommendedAction ? 0 : 1
    const bRec = b.recommendedAction ? 0 : 1
    if (aRec !== bRec) return aRec - bRec
    return a.courseTitle.localeCompare(b.courseTitle, 'vi') || a.skillKey.localeCompare(b.skillKey)
  })

  return {
    totalCourses: courses.length,
    totalSkills,
    proficientCount,
    items,
  }
}

