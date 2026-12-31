import type { SubmitAttemptRequest, SubmitAttemptResult } from '@sopiskill/shared'
import { ApiError } from '../api/client'
import {
  getOfflineDriver,
  isBrowserOffline,
  isLikelyNetworkError,
  type OfflineQuizQueueItem,
} from './offlineDb'

export const OFFLINE_QUEUE_UPDATED_EVENT = 'sopiskill:offline-queue-updated'

export type SyncedQuizAttemptEventDetail = {
  questionId: string
  idempotencyKey: string
  result: SubmitAttemptResult
}

export type OfflineQuizSyncSummary = {
  synced: number
  failed: number
  remaining: number
  results: SyncedQuizAttemptEventDetail[]
}

export type QuizSubmitExecutor = (
  questionId: string,
  payload: SubmitAttemptRequest,
  idempotencyKey: string,
) => Promise<SubmitAttemptResult>

function emitQueueUpdated(detail?: { syncedResults?: SyncedQuizAttemptEventDetail[] }) {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_UPDATED_EVENT, { detail }))
  }
}

export async function enqueueOfflineQuizAttempt(input: {
  questionId: string
  lessonId?: string
  payload: SubmitAttemptRequest
  idempotencyKey: string
}): Promise<OfflineQuizQueueItem<SubmitAttemptRequest>> {
  const driver = getOfflineDriver()
  const existing = await driver.get<OfflineQuizQueueItem<SubmitAttemptRequest>>(
    'quizQueue',
    input.idempotencyKey,
  )
  if (existing) {
    return existing
  }

  const item: OfflineQuizQueueItem<SubmitAttemptRequest> = {
    id: input.idempotencyKey,
    idempotencyKey: input.idempotencyKey,
    questionId: input.questionId,
    lessonId: input.lessonId,
    questionVersionId: input.payload.questionVersionId,
    payload: input.payload,
    createdAt: new Date().toISOString(),
    retryCount: 0,
    status: 'pending',
    lastError: null,
  }
  await driver.put('quizQueue', item.id, item)
  emitQueueUpdated()
  return item
}

export async function listOfflineQuizQueue(): Promise<OfflineQuizQueueItem<SubmitAttemptRequest>[]> {
  const items = await getOfflineDriver().getAll<OfflineQuizQueueItem<SubmitAttemptRequest>>('quizQueue')
  return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export async function removeOfflineQuizQueueItem(idempotencyKey: string): Promise<void> {
  await getOfflineDriver().delete('quizQueue', idempotencyKey)
  emitQueueUpdated()
}

const syncs = new WeakMap<ReturnType<typeof getOfflineDriver>, Promise<OfflineQuizSyncSummary>>()

export async function syncOfflineQuizQueue(
  submitFn: QuizSubmitExecutor,
): Promise<OfflineQuizSyncSummary> {
  const driver = getOfflineDriver()
  const existing = syncs.get(driver)
  if (existing) return existing

  const activeSyncPromise = (async () => {
    const items = await listOfflineQuizQueue()
    const pendingItems = items.filter(item => item.status === 'pending' || item.status === 'syncing')
    if (pendingItems.length === 0 || isBrowserOffline()) {
      return { synced: 0, failed: 0, remaining: pendingItems.length, results: [] }
    }

    let synced = 0
    let failed = 0
    const results: SyncedQuizAttemptEventDetail[] = []

    for (const item of pendingItems) {
      if (driver !== getOfflineDriver() || isBrowserOffline()) break

      await driver.put('quizQueue', item.id, {
        ...item,
        status: 'syncing',
      })

      try {
        if (driver !== getOfflineDriver()) break
        const result = await submitFn(item.questionId, item.payload, item.idempotencyKey)
        await driver.delete('quizQueue', item.id)
        synced += 1
        results.push({
          questionId: item.questionId,
          idempotencyKey: item.idempotencyKey,
          result,
        })
      } catch (error) {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
          // Permanent 4xx error (e.g. 409 IDEMPOTENCY_CONFLICT or QUESTION_VERSION_OUTDATED)
          await driver.put('quizQueue', item.id, {
            ...item,
            status: 'failed',
            retryCount: item.retryCount + 1,
            lastError: `${error.code}: ${error.message}`,
          })
          failed += 1
        } else if (isLikelyNetworkError(error) || (error instanceof ApiError && error.status >= 500)) {
          await driver.put('quizQueue', item.id, {
            ...item,
            status: 'pending',
            retryCount: item.retryCount + 1,
            lastError: error instanceof Error ? error.message : 'Network error',
          })
          // Stop trying subsequent items while network is still down.
          if (isLikelyNetworkError(error)) break
        } else {
          await driver.put('quizQueue', item.id, {
            ...item,
            status: 'pending',
            retryCount: item.retryCount + 1,
            lastError: error instanceof Error ? error.message : 'Unknown error',
          })
        }
      }
    }

    const remainingList = await driver.getAll<OfflineQuizQueueItem>('quizQueue')
    const remaining = remainingList.filter(i => i.status === 'pending').length
    if (driver === getOfflineDriver()) emitQueueUpdated({ syncedResults: results })
    return { synced, failed, remaining, results }
  })().finally(() => {
    syncs.delete(driver)
  })

  syncs.set(driver, activeSyncPromise)
  return activeSyncPromise
}

export function attachOfflineQuizAutoSync(submitFn: QuizSubmitExecutor): () => void {
  if (typeof window === 'undefined') return () => {}
  const handleOnline = () => {
    void syncOfflineQuizQueue(submitFn)
  }
  window.addEventListener('online', handleOnline)
  if (!isBrowserOffline()) {
    void syncOfflineQuizQueue(submitFn)
  }
  return () => {
    window.removeEventListener('online', handleOnline)
  }
}
