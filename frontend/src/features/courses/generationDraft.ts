import { generationRequestSchema, uuidSchema, type CreateCourseRequest, type GenerationRequest } from '@sopiskill/shared'
import * as z from 'zod'
import { generateIdempotencyKey } from '../learning/api'
import { clearSelectedSourceContext, type SelectedSourceContext } from '../resources/api'
import { createDraft, startGeneration } from './api'

const question = z.strictObject({
  id: z.string(), prompt: z.string(), kind: z.enum(['single', 'multi', 'freeform']),
  choices: z.array(z.strictObject({ value: z.string(), label: z.string() })).optional(),
})
export type InterviewQuestion = z.infer<typeof question>
export const interviewDraft = z.strictObject({
  topic: z.string(), step: z.number().int().nonnegative(),
  questions: z.array(question).min(1), answers: z.record(z.string(), z.string()),
}).refine(value => value.step < value.questions.length)
export const formDraft = z.strictObject({
  goal: z.string(), level: generationRequestSchema.shape.targetLevel, count: z.string(),
})
const pending = z.strictObject({ courseId: uuidSchema, key: uuidSchema, input: generationRequestSchema })

export function draftKey(userId: string, source: SelectedSourceContext | null, page: 'interview' | 'form') {
  const scope = source ? [source.sourceId, ...source.selectedSectionAnchors] : []
  return `sopiskill.generation.${userId}.${page}.${JSON.stringify(scope)}`
}

export function readDraft<T>(key: string, schema: z.ZodType<T>): T | null {
  try {
    const result = schema.safeParse(JSON.parse(sessionStorage.getItem(key) ?? 'null'))
    return result.success ? result.data : null
  } catch {
    return null
  }
}

export function writeDraft(key: string, value: unknown) {
  try {
    if (value === null) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Browsers may disable storage. Never retry a successful server request because of this.
  }
}

export async function submitGeneration(userId: string, source: SelectedSourceContext | null,
  request: GenerationRequest, course: CreateCourseRequest, existingCourseId?: string) {
  const input = generationRequestSchema.parse({
    ...request,
    sourceId: source?.sourceId,
    selectedSectionAnchors: source?.selectedSectionAnchors.length ? source.selectedSectionAnchors : undefined,
  })
  const key = `sopiskill.generation.pending.${userId}`
  let attempt = readDraft(key, pending)
  if (
    !attempt ||
    JSON.stringify(attempt.input) !== JSON.stringify(input) ||
    (existingCourseId && attempt.courseId !== existingCourseId)
  ) {
    const courseId = existingCourseId ?? (await createDraft(course)).id
    attempt = { courseId, input, key: generateIdempotencyKey() }
    writeDraft(key, attempt)
  }
  const job = await startGeneration(attempt.courseId, attempt.input, attempt.key)
  writeDraft(key, null)
  writeDraft(draftKey(userId, source, 'interview'), null)
  writeDraft(draftKey(userId, source, 'form'), null)
  clearSelectedSourceContext(userId)
  try {
    sessionStorage.setItem('sopiskill.generation.job.' + job.courseId, job.jobId)
  } catch {
    // The job URL remains usable.
  }
  return job
}
