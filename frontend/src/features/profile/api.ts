import * as z from 'zod'
import { dataResponseSchema, paginationMetaSchema, utcTimestampSchema, uuidSchema } from '@sopiskill/shared'
import { request } from '../../shared/api/client'

export const weekActivityDaySchema = z.strictObject({
  date: z.string().min(1),
  dayOfWeek: z.number().int().min(1).max(7),
  xpEarned: z.number().int().min(0),
  isToday: z.boolean(),
})

export const milestoneItemSchema = z.strictObject({
  id: z.string().min(1),
  title: z.string().min(1),
  earned: z.boolean(),
})

export const meStatsSchema = z.strictObject({
  streakDays: z.number().int().min(0),
  totalXp: z.number().int().min(0),
  accuracyPercent: z.number().int().min(0).max(100),
  totalAttempts: z.number().int().min(0).optional(),
  milestonesEarned: z.number().int().min(0),
  milestonesTotal: z.number().int().min(0),
  weekActivity: z.array(weekActivityDaySchema).max(7),
  milestones: z.array(milestoneItemSchema),
})

export const meStatsResponseSchema = dataResponseSchema(meStatsSchema)

export const notificationItemSchema = z.strictObject({
  id: uuidSchema,
  kind: z.string().min(1).optional(),
  title: z.string().min(1),
  body: z.string(),
  actionUrl: z.string().min(1).nullable().optional(),
  readAt: utcTimestampSchema.nullable().optional(),
  read: z.boolean().optional(),
  createdAt: utcTimestampSchema,
})

const notificationListResponseSchema = z.strictObject({
  data: z.array(notificationItemSchema),
  meta: paginationMetaSchema.optional(),
})

export type WeekActivityDayDTO = z.infer<typeof weekActivityDaySchema>
export type MeStatsDTO = z.infer<typeof meStatsSchema>
export type NotificationItemDTO = z.infer<typeof notificationItemSchema>

export type NotificationInboxDTO = {
  items: NotificationItemDTO[]
  unreadCount: number
}

export const NOTIFICATIONS_UPDATED_EVENT = 'sopiskill:notifications-updated'

export function isNotificationRead(item: NotificationItemDTO): boolean {
  if (typeof item.read === 'boolean') return item.read
  return Boolean(item.readAt)
}

export async function loadMeStats(): Promise<MeStatsDTO> {
  const { data } = await request('/me/stats', meStatsResponseSchema, { auth: true })
  return data
}

export async function loadNotifications(page = 1): Promise<NotificationInboxDTO> {
  const { data } = await request(
    `/notifications?page=${page}&limit=20`,
    notificationListResponseSchema,
    { auth: true },
  )
  const unreadCount = data.filter(item => !isNotificationRead(item)).length
  return { items: data, unreadCount }
}

export async function markAllNotificationsRead(): Promise<void> {
  await request('/notifications/read-all', { parse: () => undefined }, {
    method: 'POST',
    auth: true,
  })
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(NOTIFICATIONS_UPDATED_EVENT))
  }
}
