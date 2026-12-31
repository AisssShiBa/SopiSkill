import * as z from 'zod'
import {
  dataResponseSchema,
  paginationMetaSchema,
  utcTimestampSchema,
  uuidSchema,
} from '@sopiskill/shared'
import { request } from '../../shared/api/client'

export const ALLOWED_SOURCE_EXTENSIONS = ['pdf', 'docx', 'epub', 'md', 'txt'] as const
export type SourceFileType = (typeof ALLOWED_SOURCE_EXTENSIONS)[number]
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024 // 25 MB

export const sourceTypeSchema = z.enum(ALLOWED_SOURCE_EXTENSIONS)
export const sourceStatusSchema = z.enum(['uploaded', 'ingesting', 'ready', 'failed'])

export const sourceBriefSectionSchema = z.strictObject({
  anchor: z.string().min(1).max(200),
  title: z.string().min(1).max(300),
  pageStart: z.number().int().min(1).nullable().optional(),
  pageEnd: z.number().int().min(1).nullable().optional(),
})

export const sourceBriefSchema = z.strictObject({
  summary: z.string().min(1),
  sections: z.array(sourceBriefSectionSchema),
})

export const sourceItemSchema = z.strictObject({
  id: uuidSchema,
  title: z.string().min(1),
  sourceType: sourceTypeSchema,
  status: sourceStatusSchema,
  byteSize: z.number().int().min(0).optional(),
  isPublic: z.boolean().optional(),
  briefJson: sourceBriefSchema.nullable().optional(),
  createdAt: utcTimestampSchema,
})

const sourceListResponseSchema = z.strictObject({
  data: z.array(sourceItemSchema),
  meta: paginationMetaSchema.optional(),
})

const sourceDetailResponseSchema = dataResponseSchema(sourceItemSchema)

const sourceUploadResponseSchema = dataResponseSchema(
  z.strictObject({
    sourceId: uuidSchema,
    uploadUrl: z.string().min(1),
    objectKey: z.string().min(1).optional(),
    headers: z.record(z.string(), z.string()).optional(),
  }),
)

const sourceIngestResponseSchema = dataResponseSchema(
  z.strictObject({
    sourceId: uuidSchema,
    status: z.enum(['ingesting', 'ready']),
    jobId: uuidSchema.optional(),
  }),
)

export type SourceItemDTO = z.infer<typeof sourceItemSchema>
export type SourceBriefSectionDTO = z.infer<typeof sourceBriefSectionSchema>
export type SourceUploadDTO = ReturnType<typeof sourceUploadResponseSchema.parse>['data']
export type SourceIngestDTO = ReturnType<typeof sourceIngestResponseSchema.parse>['data']

export type SelectedSourceContext = {
  sourceId: string
  sourceTitle: string
  selectedSectionAnchors: string[]
}

const SELECTED_SOURCE_STORAGE_KEY = 'sopiskill.generation.selectedSource'

export function validateSourceFile(
  file: Pick<File, 'name' | 'size'>,
): { ok: true; sourceType: SourceFileType; title: string } | { ok: false; error: string } {
  const name = file.name.trim()
  const dotIdx = name.lastIndexOf('.')
  const ext = dotIdx >= 0 ? name.slice(dotIdx + 1).toLowerCase() : ''
  const parsedType = sourceTypeSchema.safeParse(ext)
  if (!parsedType.success) {
    return {
      ok: false,
      error: `Định dạng .${ext || '?'} chưa được hỗ trợ. Chỉ nhận: ${ALLOWED_SOURCE_EXTENSIONS.join(', ')}.`,
    }
  }
  if (file.size <= 0) {
    return { ok: false, error: 'Tệp rỗng, vui lòng chọn tài liệu có nội dung.' }
  }
  if (file.size > MAX_SOURCE_BYTES) {
    return { ok: false, error: 'Tệp vượt quá giới hạn tối đa 25 MB.' }
  }
  const title = (dotIdx > 0 ? name.slice(0, dotIdx) : name).slice(0, 200) || 'Tài liệu mới'
  return { ok: true, sourceType: parsedType.data, title }
}

export async function listSources(page = 1, limit = 20): Promise<SourceItemDTO[]> {
  const { data } = await request(
    `/sources?page=${page}&limit=${limit}`,
    sourceListResponseSchema,
    { auth: true },
  )
  return data
}

export async function discoverPublicSources(query = ''): Promise<SourceItemDTO[]> {
  const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''
  const { data } = await request(`/sources/discover${qs}`, sourceListResponseSchema, { auth: true })
  return data
}

export async function loadSourceDetail(sourceId: string): Promise<SourceItemDTO> {
  const { data } = await request(
    `/sources/${encodeURIComponent(sourceId)}`,
    sourceDetailResponseSchema,
    { auth: true },
  )
  return data
}

export async function requestSourceUpload(input: {
  title: string
  sourceType: SourceFileType
  byteSize: number
  contentType?: string
}): Promise<SourceUploadDTO> {
  const { data } = await request('/sources/upload', sourceUploadResponseSchema, {
    method: 'POST',
    auth: true,
    body: input,
  })
  return data
}

export async function uploadFileToPresignedUrl(
  uploadUrl: string,
  file: Blob,
  headers?: Record<string, string>,
): Promise<void> {
  const url = new URL(uploadUrl)
  if (url.origin === globalThis.location?.origin && /^\/api\/v1\/sources\/[a-f0-9-]{36}\/content$/i.test(url.pathname)) {
    await request(url.pathname.slice('/api/v1'.length), z.strictObject({ ok: z.literal(true) }), {
      method: 'PUT',
      auth: true,
      headers: { 'Content-Type': 'application/octet-stream' },
      rawBody: file,
    })
    return
  }
  const response = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      ...(file.type ? { 'Content-Type': file.type } : {}),
      ...(headers ?? {}),
    },
    body: file,
  })
  if (!response.ok) {
    throw new Error(`Tải tệp lên kho lưu trữ thất bại (HTTP ${response.status}).`)
  }
}

export async function triggerSourceIngest(
  sourceId: string,
  idempotencyKey: string,
): Promise<SourceIngestDTO> {
  const { data } = await request(
    `/sources/${encodeURIComponent(sourceId)}/ingest`,
    sourceIngestResponseSchema,
    {
      method: 'POST',
      auth: true,
      idempotencyKey,
    },
  )
  return data
}

export function saveSelectedSourceContext(userId: string, context: SelectedSourceContext): void {
  if (typeof sessionStorage === 'undefined') return
  try {
    sessionStorage.setItem(SELECTED_SOURCE_STORAGE_KEY + '.' + userId, JSON.stringify(context))
  } catch {
    // Ignore quota errors.
  }
}

export function readSelectedSourceContext(userId: string): SelectedSourceContext | null {
  if (typeof sessionStorage === 'undefined') return null
  try {
    const raw = sessionStorage.getItem(SELECTED_SOURCE_STORAGE_KEY + '.' + userId)
    if (!raw) return null
    const parsed = z.strictObject({
      sourceId: uuidSchema,
      sourceTitle: z.string().min(1),
      selectedSectionAnchors: z.array(z.string().min(1)),
    }).safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export function clearSelectedSourceContext(userId: string): void {
  if (typeof sessionStorage === 'undefined') return
  try {
    sessionStorage.removeItem(SELECTED_SOURCE_STORAGE_KEY + '.' + userId)
  } catch {
    // Ignore storage errors.
  }
}

export async function deleteSource(sourceId: string): Promise<void> {
  await request(`/sources/${encodeURIComponent(sourceId)}`, { parse: () => null }, {
    auth: true,
    method: 'DELETE',
  })
}
