import * as z from 'zod'
import { dataResponseSchema, utcTimestampSchema, uuidSchema } from '@sopiskill/shared'
import { request } from '../../shared/api/client'

export const learnerMemoryNoteSchema = z.strictObject({
  id: uuidSchema,
  courseId: uuidSchema.nullable().optional(),
  layer: z.enum(['profile', 'course_pattern']),
  origin: z.enum(['system_inferred', 'user_edited']),
  content: z.string().trim().min(1).max(280),
  confidence: z.number().min(0).max(1),
  enabled: z.boolean(),
  userLocked: z.boolean(),
  createdAt: utcTimestampSchema,
  updatedAt: utcTimestampSchema,
})

const memoryListResponseSchema = dataResponseSchema(z.array(learnerMemoryNoteSchema))
const memoryDetailResponseSchema = dataResponseSchema(learnerMemoryNoteSchema)

export type LearnerMemoryNoteDTO = z.infer<typeof learnerMemoryNoteSchema>

export async function loadLearnerMemories(): Promise<LearnerMemoryNoteDTO[]> {
  const { data } = await request('/me/memories', memoryListResponseSchema, { auth: true })
  return data
}

export async function updateLearnerMemory(
  memoryId: string,
  patch: { enabled?: boolean; userLocked?: boolean; content?: string },
): Promise<LearnerMemoryNoteDTO> {
  const { data } = await request(
    `/me/memories/${encodeURIComponent(memoryId)}`,
    memoryDetailResponseSchema,
    {
      method: 'PATCH',
      auth: true,
      body: patch,
    },
  )
  return data
}

export async function deleteLearnerMemory(memoryId: string): Promise<void> {
  await request(
    `/me/memories/${encodeURIComponent(memoryId)}`,
    { parse: () => undefined },
    { method: 'DELETE', auth: true },
  )
}
