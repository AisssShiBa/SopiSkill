const assert = require('node:assert/strict')
const path = require('node:path')
const { chromium } = require('playwright-core')

const UUID_V4 = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i
const TIMESTAMP = '2026-12-27T09:00:00.000Z'

const USER_ID = '11111111-1111-4111-8111-111111111113'
const COURSE_ID = '22222222-2222-4222-8222-222222222213'
const LESSON_ID = '33333333-3333-4333-8333-333333333313'
const SKILL_ID = '44444444-4444-4444-8444-444444444413'
const QUESTION_ID = '66666666-6666-4666-8666-666666666613'
const QUESTION_VERSION_ID = '77777777-7777-4777-8777-777777777713'
const ATTEMPT_ID = '88888888-8888-4888-8888-888888888813'

async function run() {
  const output = path.resolve(__dirname)
  const uiUrl = process.env.SOPI_UI_URL || 'http://127.0.0.1:4173'
  const executablePath =
    process.env.CHROMIUM_PATH ||
    '/home/nguyenhuu/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'

  const browser = await chromium.launch({ executablePath })
  const context = await browser.newContext({ viewport: { width: 1280, height: 960 } })
  const page = await context.newPage()

  let syncedQuizKey = null
  let syncedQuizCalls = 0
  let offlineMode = false

  try {
    await context.route('**/api/v1/**', async route => {
      const req = route.request()
      const url = new URL(req.url())
      const pathname = url.pathname

      if (offlineMode) {
        await route.abort('internetdisconnected')
        return
      }

      if (pathname === '/api/v1/auth/refresh') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: { accessToken: 'w13-e2e-token', tokenType: 'Bearer', expiresIn: 900 },
          }),
        })
        return
      }

      if (pathname === '/api/v1/auth/me') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              id: USER_ID,
              email: 'huu.w13@sopiskill.local',
              displayName: 'Nguyễn Hữu',
              createdAt: TIMESTAMP,
            },
          }),
        })
        return
      }

      if (pathname === '/api/v1/me/stats') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              streakDays: 7,
              totalXp: 420,
              accuracyPercent: 92,
              weekActivity: [],
              milestones: [],
            },
          }),
        })
        return
      }

      if (pathname === '/api/v1/notifications') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: [],
            meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
          }),
        })
        return
      }

      if (pathname === `/api/v1/lessons/${LESSON_ID}`) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              id: LESSON_ID,
              courseId: COURSE_ID,
              position: 1,
              title: 'Bài 1: Danh sách liên kết đơn & Con trỏ Head',
              content: 'Mỗi nút chứa giá trị và con trỏ next trỏ tới nút tiếp theo.',
              blocks: {
                sections: [
                  {
                    heading: 'Cấu trúc Node',
                    body: 'Mỗi nút trong danh sách liên kết đơn gồm trường dữ liệu và con trỏ next.',
                  },
                ],
                takeaway: 'Chèn phần tử vào đầu danh sách đạt độ phức tạp O(1).',
                terms: [{ term: 'Head', definition: 'Con trỏ giữ địa chỉ nút đầu tiên.' }],
              },
            },
          }),
        })
        return
      }

      if (pathname === `/api/v1/lessons/${LESSON_ID}/questions`) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: [
              {
                id: QUESTION_ID,
                type: 'single_choice',
                questionVersionId: QUESTION_VERSION_ID,
                versionNumber: 1,
                prompt: 'Độ phức tạp thời gian khi chèn một nút mới vào đầu danh sách liên kết đơn là bao nhiêu?',
                options: [
                  { id: 'opt-a', text: 'O(1)' },
                  { id: 'opt-b', text: 'O(n)' },
                ],
              },
            ],
          }),
        })
        return
      }

      if (pathname === `/api/v1/questions/${QUESTION_ID}/attempts` && req.method() === 'POST') {
        syncedQuizCalls += 1
        syncedQuizKey = req.headers()['idempotency-key'] || null
        assert.match(syncedQuizKey || '', UUID_V4)
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              attemptId: ATTEMPT_ID,
              questionId: QUESTION_ID,
              questionVersionId: QUESTION_VERSION_ID,
              isCorrect: true,
              correctOptionId: 'opt-a',
              explanation: 'Chỉ cần cập nhật con trỏ next và head nên tốn O(1).',
              feedback: 'Chính xác! Bạn đã nắm vững thao tác chèn đầu O(1).',
              attemptNumber: 1,
              solutionRevealed: true,
              masteryStatus: 'proficient',
              skill: { id: SKILL_ID, skillKey: 'KC-LL-01', name: 'Node & Head Pointer' },
              submittedAt: TIMESTAMP,
            },
          }),
        })
        return
      }

      if (pathname === `/api/v1/courses/${COURSE_ID}/lessons`) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: [
              {
                id: LESSON_ID,
                courseId: COURSE_ID,
                position: 1,
                title: 'Bài 1: Danh sách liên kết đơn & Con trỏ Head',
              },
            ],
          }),
        })
        return
      }

      if (pathname === `/api/v1/courses/${COURSE_ID}/skills`) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              courseId: COURSE_ID,
              mappingVersionId: '99999999-9999-4999-8999-999999999913',
              versionNumber: 1,
              skills: [{ id: SKILL_ID, skillKey: 'KC-LL-01', name: 'Node & Head Pointer', description: null }],
              prerequisites: [],
            },
          }),
        })
        return
      }

      if (pathname === `/api/v1/courses/${COURSE_ID}/learner-state`) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              courseId: COURSE_ID,
              modelVersion: 'rule-v1',
              skills: [
                {
                  skillId: SKILL_ID,
                  skillKey: 'KC-LL-01',
                  name: 'Node & Head Pointer',
                  status: 'learning',
                  updatedAt: TIMESTAMP,
                },
              ],
            },
          }),
        })
        return
      }

      if (pathname === `/api/v1/courses/${COURSE_ID}/next-action`) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: null }),
        })
        return
      }

      await route.fulfill({ status: 404, contentType: 'application/json', body: '{}' })
    })

    // 1. Open lesson online -> caches lesson + questions in IndexedDB & registers Service Worker
    await context.addCookies([{ name: 'csrf_token', value: 'w13-csrf', url: uiUrl }])
    await page.goto(`${uiUrl}/lesson/${LESSON_ID}`, { waitUntil: 'networkidle' })
    await page.getByRole('heading', { name: /Danh sách liên kết đơn/i }).waitFor()

    const swRegistered = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false
      const reg = await navigator.serviceWorker.ready
      return Boolean(reg && reg.active)
    })
    assert.equal(swRegistered, true, 'Service Worker must be active')

    // Open Quiz phase once online so questions are cached in IndexedDB
    await page.getByRole('button', { name: /Bắt đầu làm bài tập/i }).click()
    await page.getByText(/Độ phức tạp thời gian khi chèn/i).waitFor()
    await page.getByRole('button', { name: /Xem lại lý thuyết/i }).click()

    // 2. Go OFFLINE -> verify lesson content & offline banner/badge render cleanly
    offlineMode = true
    await context.setOffline(true)
    await page.evaluate(() => window.dispatchEvent(new Event('offline')))

    await page.getByTestId('lesson-offline-badge').waitFor()
    await page.getByTestId('pwa-offline-banner').waitFor()
    await page.getByText(/Mỗi nút trong danh sách liên kết đơn/i).waitFor()
    await page.screenshot({ path: path.join(output, '01-offline-lesson-cache.png'), fullPage: true })

    // 3. While still OFFLINE -> open Quiz from IndexedDB & submit -> queued with Idempotency-Key
    await page.getByRole('button', { name: /Bắt đầu làm bài tập/i }).click()
    await page.getByLabel('O(1)').check()
    await page.getByRole('button', { name: 'Nộp đáp án' }).click()
    await page.getByTestId('quiz-offline-queued').waitFor()

    const queuedItem = await page.evaluate(async () => {
      return new Promise((resolve, reject) => {
        const req = indexedDB.open('sopiskill-offline-v1', 1)
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result
          const tx = db.transaction('quizQueue', 'readonly')
          const getAll = tx.objectStore('quizQueue').getAll()
          getAll.onsuccess = () => resolve(getAll.result[0] || null)
          getAll.onerror = () => reject(getAll.error)
        }
      })
    })
    assert.ok(queuedItem, 'Offline quiz submission must be persisted in IndexedDB quizQueue')
    assert.match(queuedItem.idempotencyKey, UUID_V4)
    assert.equal(syncedQuizCalls, 0)

    // Go back ONLINE -> auto-sync sends exact same Idempotency-Key and displays graded result
    offlineMode = false
    await context.setOffline(false)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))

    await page.getByText(/Chính xác! Bạn đã nắm vững thao tác chèn đầu O\(1\)/i).waitFor({ timeout: 5000 })
    assert.equal(syncedQuizCalls, 1)
    assert.equal(syncedQuizKey, queuedItem.idempotencyKey, 'Auto-sync must preserve exact Idempotency-Key')

    const remainingCount = await page.evaluate(async () => {
      return new Promise((resolve, reject) => {
        const req = indexedDB.open('sopiskill-offline-v1', 1)
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result
          const tx = db.transaction('quizQueue', 'readonly')
          const getAll = tx.objectStore('quizQueue').getAll()
          getAll.onsuccess = () => resolve(getAll.result.length)
          getAll.onerror = () => reject(getAll.error)
        }
      })
    })
    assert.equal(remainingCount, 0, 'Offline quiz queue must drain to 0 after sync')

    await page.screenshot({ path: path.join(output, '02-offline-quiz-queue-and-sync.png'), fullPage: true })
    console.log('W13-WAVE5-FE Offline PWA E2E PASS: SW + IndexedDB lesson/quiz cache + offline Quiz queue auto-sync verified.')
  } finally {
    await browser.close()
  }
}

run().catch(err => {
  console.error(err)
  process.exit(1)
})
