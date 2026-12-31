/**
 * IndexedDB offline cache for SopiSkill PWA:
 * - lessons: opened LessonDetail records
 * - lessonQuestions: QuestionPublicDTO[] per lesson
 * - quizQueue: pending offline quiz attempts with preserved Idempotency-Key
 */

const DB_NAME = 'sopiskill-offline-v1'
const DB_VERSION = 1

export type OfflineStoreName =
  | 'lessons'
  | 'lessonQuestions'
  | 'quizQueue'

export type CachedLessonRecord<T = unknown> = {
  lessonId: string
  courseId: string
  data: T
  cachedAt: string
}

export type CachedQuestionsRecord<T = unknown> = {
  lessonId: string
  data: T
  cachedAt: string
}

export type OfflineQuizQueueItem<TPayload = unknown> = {
  id: string
  idempotencyKey: string
  questionId: string
  lessonId?: string
  questionVersionId: string
  payload: TPayload
  createdAt: string
  retryCount: number
  status: 'pending' | 'syncing' | 'failed'
  lastError: string | null
}

export interface OfflineStorageDriver {
  get<T>(store: OfflineStoreName, key: string): Promise<T | null>
  put<T>(store: OfflineStoreName, key: string, value: T): Promise<void>
  delete(store: OfflineStoreName, key: string): Promise<void>
  getAll<T>(store: OfflineStoreName): Promise<T[]>
  clear(store: OfflineStoreName): Promise<void>
}

const STORE_KEY_PATHS: Record<OfflineStoreName, string> = {
  lessons: 'lessonId',
  lessonQuestions: 'lessonId',
  quizQueue: 'id',
}

function createMemoryDriver(): OfflineStorageDriver {
  const stores: Record<OfflineStoreName, Map<string, unknown>> = {
    lessons: new Map(),
    lessonQuestions: new Map(),
    quizQueue: new Map(),
  }

  return {
    async get<T>(store: OfflineStoreName, key: string): Promise<T | null> {
      return (stores[store].get(key) as T | undefined) ?? null
    },
    async put<T>(store: OfflineStoreName, key: string, value: T): Promise<void> {
      stores[store].set(key, value)
    },
    async delete(store: OfflineStoreName, key: string): Promise<void> {
      stores[store].delete(key)
    },
    async getAll<T>(store: OfflineStoreName): Promise<T[]> {
      return Array.from(stores[store].values()) as T[]
    },
    async clear(store: OfflineStoreName): Promise<void> {
      stores[store].clear()
    },
  }
}

function openIndexedDb(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(name, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      for (const [storeName, keyPath] of Object.entries(STORE_KEY_PATHS)) {
        if (!db.objectStoreNames.contains(storeName)) {
          db.createObjectStore(storeName, { keyPath })
        }
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'))
  })
}

function createIndexedDbDriver(name: string): OfflineStorageDriver {
  let dbPromise: Promise<IDBDatabase> | null = null
  const getDb = () => {
    if (!dbPromise) dbPromise = openIndexedDb(name)
    return dbPromise
  }

  async function withStore<T>(
    storeName: OfflineStoreName,
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    const db = await getDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode)
      const store = tx.objectStore(storeName)
      const req = run(store)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error ?? new Error(`IndexedDB error in ${storeName}`))
    })
  }

  return {
    async get<T>(store: OfflineStoreName, key: string): Promise<T | null> {
      const result = await withStore<T | undefined>(store, 'readonly', s => s.get(key))
      return result ?? null
    },
    async put<T>(store: OfflineStoreName, _key: string, value: T): Promise<void> {
      await withStore(store, 'readwrite', s => s.put(value))
    },
    async delete(store: OfflineStoreName, key: string): Promise<void> {
      await withStore(store, 'readwrite', s => s.delete(key))
    },
    async getAll<T>(store: OfflineStoreName): Promise<T[]> {
      const result = await withStore<T[]>(store, 'readonly', s => s.getAll())
      return result ?? []
    },
    async clear(store: OfflineStoreName): Promise<void> {
      await withStore(store, 'readwrite', s => s.clear())
    },
  }
}

let activeDriver: OfflineStorageDriver | null = null
let ownerId: string | null = null

// Không tự gán dữ liệu cũ chưa có chủ sở hữu cho người đăng nhập tiếp theo.
export function setOfflineOwner(userId: string | null) {
  if (ownerId === userId) return
  ownerId = userId
  activeDriver = null
}

export function getOfflineDriver(): OfflineStorageDriver {
  if (activeDriver) return activeDriver
  if (ownerId && typeof globalThis.indexedDB !== 'undefined') {
    activeDriver = createIndexedDbDriver(`${DB_NAME}-${ownerId}`)
  } else {
    activeDriver = createMemoryDriver()
  }
  return activeDriver
}

/** Testing helper to swap in a clean in-memory driver. */
export function setOfflineDriverForTests(driver: OfflineStorageDriver | null): void {
  activeDriver = driver
}

export function createInMemoryOfflineDriver(): OfflineStorageDriver {
  return createMemoryDriver()
}

export function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

export function isLikelyNetworkError(error: unknown): boolean {
  if (isBrowserOffline()) return true
  if (error instanceof TypeError) return true
  if (error instanceof Error && /network|failed to fetch|load failed|offline/i.test(error.message)) {
    return true
  }
  return false
}

export async function cacheLesson<T extends { id: string; courseId: string }>(lesson: T): Promise<void> {
  try {
    const record: CachedLessonRecord<T> = {
      lessonId: lesson.id,
      courseId: lesson.courseId,
      data: lesson,
      cachedAt: new Date().toISOString(),
    }
    await getOfflineDriver().put('lessons', lesson.id, record)
  } catch {
    // Best-effort offline caching should never break live flows.
  }
}

export async function getCachedLesson<T>(lessonId: string): Promise<CachedLessonRecord<T> | null> {
  try {
    return await getOfflineDriver().get<CachedLessonRecord<T>>('lessons', lessonId)
  } catch {
    return null
  }
}

export async function cacheLessonQuestions<T>(lessonId: string, questions: T): Promise<void> {
  try {
    const record: CachedQuestionsRecord<T> = {
      lessonId,
      data: questions,
      cachedAt: new Date().toISOString(),
    }
    await getOfflineDriver().put('lessonQuestions', lessonId, record)
  } catch {
    // Best-effort offline caching.
  }
}

export async function getCachedLessonQuestions<T>(lessonId: string): Promise<CachedQuestionsRecord<T> | null> {
  try {
    return await getOfflineDriver().get<CachedQuestionsRecord<T>>('lessonQuestions', lessonId)
  } catch {
    return null
  }
}
