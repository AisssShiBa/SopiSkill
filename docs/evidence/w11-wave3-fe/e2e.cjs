const assert = require('node:assert/strict')
const path = require('node:path')
const { chromium } = require('playwright-core')

const UUID_V4 = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i
const TIMESTAMP = '2026-12-25T03:00:00.000Z'

const SOURCE_ID = '44444444-4444-4444-8444-444444444499'
const W11_COURSE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa11'
const W11_JOB_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb11'
const W11_LESSON_1_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddd11'
const W11_SKILL_1_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee11'
const W11_TUTOR_SESSION_ID = '55555555-5555-4555-8555-555555555511'
const MEMORY_1_ID = '66666666-6666-4666-8666-666666666611'
const MEMORY_2_ID = '66666666-6666-4666-8666-666666666612'

// Tiny valid SVG image served through authenticated /api/v1/library/figures/...
const FIGURE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="140" viewBox="0 0 480 140">
  <rect width="480" height="140" rx="12" fill="#f5f3ff"/>
  <rect x="24" y="45" width="110" height="50" rx="8" fill="#6d28d9"/>
  <text x="79" y="75" fill="#fff" font-size="14" text-anchor="middle" font-family="sans-serif">Node 1 | next</text>
  <line x1="134" y1="70" x2="180" y2="70" stroke="#4c1d95" stroke-width="3"/>
  <rect x="180" y="45" width="110" height="50" rx="8" fill="#6d28d9"/>
  <text x="235" y="75" fill="#fff" font-size="14" text-anchor="middle" font-family="sans-serif">Node 2 | next</text>
  <line x1="290" y1="70" x2="340" y2="70" stroke="#4c1d95" stroke-width="3"/>
  <rect x="340" y="45" width="90" height="50" rx="8" fill="#ede9fe" stroke="#6d28d9" stroke-width="2"/>
  <text x="385" y="75" fill="#4c1d95" font-size="14" text-anchor="middle" font-family="sans-serif">NULL</text>
</svg>`

async function run() {
  const output = path.resolve(__dirname)
  const uiUrl = process.env.SOPI_UI_URL || 'http://127.0.0.1:5173'
  const executablePath =
    process.env.CHROMIUM_PATH ||
    '/home/nguyenhuu/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'

  const browser = await chromium.launch({ executablePath })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 960 } })

    const sourcesDb = []
    let capturedGenPayload = null
    let capturedFigureAuthHeader = null
    let stopCalled = false
    let memoriesDb = [
      {
        id: MEMORY_1_ID,
        courseId: W11_COURSE_ID,
        layer: 'course_pattern',
        origin: 'system_inferred',
        content: 'Thường hay quên kiểm tra con trỏ head === null trước khi duyệt.',
        confidence: 0.88,
        enabled: true,
        userLocked: false,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
      },
      {
        id: MEMORY_2_ID,
        courseId: null,
        layer: 'profile',
        origin: 'user_edited',
        content: 'Ưu tiên ví dụ trực quan bằng sơ đồ bộ nhớ và code TypeScript ngắn.',
        confidence: 0.95,
        enabled: true,
        userLocked: true,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
      },
    ]

    // Intercept Wave 3 endpoints
    await page.route('**/api/v1/sources/upload', async route => {
      const body = route.request().postDataJSON()
      assert.equal(body.sourceType, 'md')
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            sourceId: SOURCE_ID,
            uploadUrl: `${uiUrl}/mock-presigned-upload/${SOURCE_ID}`,
          },
        }),
      })
    })

    await page.route(`**/mock-presigned-upload/${SOURCE_ID}`, async route => {
      assert.equal(route.request().method(), 'PUT')
      await route.fulfill({ status: 200, body: 'OK' })
    })

    await page.route(`**/api/v1/sources/${SOURCE_ID}/ingest`, async route => {
      assert.match(route.request().headers()['idempotency-key'], UUID_V4)
      sourcesDb.push({
        id: SOURCE_ID,
        title: 'Giáo trình Cấu trúc Dữ liệu',
        sourceType: 'md',
        status: 'ready',
        briefJson: {
          summary: 'Tổng hợp cấu trúc Danh sách liên kết, Ngăn xếp và Hàng đợi kèm sơ đồ bộ nhớ.',
          sections: [
            { anchor: 'ch1-linked-list', title: 'Chương 1: Danh sách liên kết đơn', pageStart: 1, pageEnd: 10 },
            { anchor: 'ch2-stack', title: 'Chương 2: Ngăn xếp (Stack)', pageStart: 11, pageEnd: 20 },
            { anchor: 'ch3-queue', title: 'Chương 3: Hàng đợi (Queue)', pageStart: 21, pageEnd: 30 },
          ],
        },
        createdAt: TIMESTAMP,
      })
      await route.fulfill({
        status: 202,
        contentType: 'application/json',
        body: JSON.stringify({ data: { sourceId: SOURCE_ID, status: 'ready' } }),
      })
    })

    await page.route(`**/api/v1/sources/${SOURCE_ID}`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: sourcesDb[0] }),
      })
    })

    await page.route('**/api/v1/sources/discover**', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 1 } }),
      })
    })

    await page.route('**/api/v1/sources?*', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: sourcesDb,
          meta: { page: 1, limit: 20, total: sourcesDb.length, totalPages: 1 },
        }),
      })
    })

    await page.route('**/api/v1/courses/*/generations', async route => {
      capturedGenPayload = route.request().postDataJSON()
      assert.match(route.request().headers()['idempotency-key'], UUID_V4)
      await route.fulfill({
        status: 202,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            courseId: W11_COURSE_ID,
            jobId: W11_JOB_ID,
            jobStatus: 'queued',
            courseStatus: 'generating',
          },
        }),
      })
    })

    await page.route(`**/api/v1/library/figures/${SOURCE_ID}/fig-linked-list`, async route => {
      capturedFigureAuthHeader = route.request().headers()['authorization'] ?? null
      await route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: FIGURE_SVG,
      })
    })

    await page.route(`**/api/v1/lessons/${W11_LESSON_1_ID}`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            id: W11_LESSON_1_ID,
            courseId: W11_COURSE_ID,
            title: 'Danh sách liên kết đơn theo tài liệu nguồn',
            position: 1,
            content: 'Fallback content',
            blocks: {
              sections: [
                { heading: 'Cấu trúc Node & Con trỏ next', body: 'Mỗi Node lưu dữ liệu và con trỏ tới Node kế tiếp, kết thúc bằng NULL.' },
              ],
              takeaway: 'Luôn kiểm tra head === null trước khi truy cập next.',
              terms: [{ term: 'head', definition: 'Con trỏ tới Node đầu tiên của danh sách.' }],
              figures: [
                { sourceId: SOURCE_ID, figureId: 'fig-linked-list', caption: 'Hình 1.1: Sơ đồ bộ nhớ danh sách liên kết đơn (từ MinIO xác thực)' },
              ],
              citations: [
                {
                  sourceTitle: 'Giáo trình Cấu trúc Dữ liệu',
                  pageNumber: 4,
                  quote: 'Danh sách liên kết đơn lưu trữ các phần tử rời rạc trong bộ nhớ và nối với nhau bằng con trỏ next.',
                  verified: true,
                },
              ],
            },
          },
        }),
      })
    })

    await page.route(`**/api/v1/lessons/${W11_LESSON_1_ID}/questions`, async route => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) })
    })

    await page.route(`**/api/v1/courses/${W11_COURSE_ID}/lessons`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [{ id: W11_LESSON_1_ID, courseId: W11_COURSE_ID, title: 'Danh sách liên kết đơn theo tài liệu nguồn', position: 1 }],
        }),
      })
    })

    await page.route(`**/api/v1/courses/${W11_COURSE_ID}/skills`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            courseId: W11_COURSE_ID,
            mappingVersionId: 'cccccccc-cccc-4ccc-8ccc-cccccccccc11',
            mappingVersionNumber: 1,
            skills: [{ id: W11_SKILL_1_ID, skillKey: 'KC-LL-01', name: 'Node & Pointer' }],
            prerequisites: [],
          },
        }),
      })
    })

    await page.route(`**/api/v1/courses/${W11_COURSE_ID}/learner-state`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            courseId: W11_COURSE_ID,
            modelType: 'bayesian_fsrs6',
            modelVersion: 'fsrs6-v1',
            skills: [{ skillId: W11_SKILL_1_ID, skillKey: 'KC-LL-01', name: 'Node & Pointer', status: 'learning', updatedAt: TIMESTAMP }],
          },
        }),
      })
    })

    await page.route(`**/api/v1/courses/${W11_COURSE_ID}/next-action`, async route => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: null }) })
    })

    await page.route(`**/api/v1/courses/${W11_COURSE_ID}/tutor-sessions`, async route => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          data: { id: W11_TUTOR_SESSION_ID, courseId: W11_COURSE_ID, title: null, createdAt: TIMESTAMP, updatedAt: TIMESTAMP },
        }),
      })
    })

    await page.route(`**/api/v1/tutor-sessions/${W11_TUTOR_SESSION_ID}`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            session: { id: W11_TUTOR_SESSION_ID, courseId: W11_COURSE_ID, title: null, createdAt: TIMESTAMP, updatedAt: TIMESTAMP },
            messages: [],
          },
        }),
      })
    })

    await page.route(`**/api/v1/tutor-sessions/${W11_TUTOR_SESSION_ID}/messages/stream`, async route => {
      assert.match(route.request().headers()['idempotency-key'], UUID_V4)
      const body = route.request().postDataJSON()
      const sseBody = [
        `event: meta\ndata: ${JSON.stringify({ kind: 'hint' })}\n\n`,
        `event: delta\ndata: ${JSON.stringify({ text: 'Gợi mở từng bước: ' })}\n\n`,
        `event: delta\ndata: ${JSON.stringify({ text: 'hãy vẽ 2 Node nối nhau rồi thử đặt head = head.next.' })}\n\n`,
        `event: visual\ndata: ${JSON.stringify({
          type: 'diagram',
          title: 'Sơ đồ con trỏ',
          content: 'head -> [10 | *] -> [20 | null]',
        })}\n\n`,
        `event: done\ndata: ${JSON.stringify({
          userMessage: { role: 'user', kind: 'chat', content: body.content, createdAt: TIMESTAMP },
          assistantMessage: {
            role: 'assistant',
            kind: 'hint',
            content: 'Gợi mở từng bước: hãy vẽ 2 Node nối nhau rồi thử đặt head = head.next.',
            createdAt: TIMESTAMP,
            visualsJson: [
              { type: 'diagram', title: 'Sơ đồ con trỏ', content: 'head -> [10 | *] -> [20 | null]' },
            ],
          },
        })}\n\n`,
      ].join('')

      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: sseBody,
      })
    })

    await page.route(`**/api/v1/tutor-sessions/${W11_TUTOR_SESSION_ID}/stop`, async route => {
      stopCalled = true
      await route.fulfill({ status: 204 })
    })

    await page.route('**/api/v1/me/memories**', async route => {
      const url = route.request().url()
      const method = route.request().method()
      if (method === 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: memoriesDb }),
        })
      }
      if (method === 'PATCH') {
        const id = url.split('/').pop()
        const patch = route.request().postDataJSON()
        memoriesDb = memoriesDb.map(item => (item.id === id ? { ...item, ...patch } : item))
        const updated = memoriesDb.find(item => item.id === id)
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: updated }),
        })
      }
      if (method === 'DELETE') {
        const id = url.split('/').pop()
        memoriesDb = memoriesDb.filter(item => item.id !== id)
        return route.fulfill({ status: 204 })
      }
      return route.continue()
    })

    // 1. Live login against PostgreSQL Backend
    await page.goto(uiUrl)
    await page.getByLabel('Email').fill(process.env.SOPI_TEST_EMAIL || 'demo.student@sopiskill.local')
    await page.getByLabel('Mật khẩu').fill(process.env.SOPI_TEST_PASSWORD || 'DemoPassword123!')
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
    await page.getByRole('heading', { name: 'Khóa học của bạn' }).waitFor()
    assert.equal(await page.getByText('Tài liệu · Xem thử').count(), 0, 'Sidebar Tài liệu không còn Xem thử')

    // 2. Upload source -> view sourceBrief -> tick sections -> navigate to /new & verify GEN payload
    await page.goto(`${uiUrl}/sources`)
    await page.locator('input[type="file"]').setInputFiles({
      name: 'dsa-notes.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# Chương 1\nDanh sách liên kết đơn.\n# Chương 2\nNgăn xếp.'),
    })
    await page.getByLabel('Tên tài liệu').fill('Giáo trình Cấu trúc Dữ liệu')
    await page.getByRole('button', { name: 'Tải lên & Trích xuất mục lục' }).click()
    await page.getByText('Chương 1: Danh sách liên kết đơn').waitFor()
    await page.getByLabel(/Chương 1: Danh sách liên kết đơn/).check()
    await page.getByLabel(/Chương 2: Ngăn xếp/).check()
    await page.screenshot({ path: path.join(output, '01-sources-upload-sections.png') })

    await page.getByRole('button', { name: /Tạo khóa học từ tài liệu này \(2 mục\)/ }).click()
    await page.waitForURL(/\/new$/)
    await page.getByText('Phạm vi: 2 chương/mục đã tick').waitFor()
    await page.getByRole('button', { name: 'Tạo đề cương' }).click()
    await page.waitForURL(new RegExp(`/new/generating/${W11_JOB_ID}$`))
    assert.equal(capturedGenPayload.sourceId, SOURCE_ID, 'GEN-01 phải nhận sourceId')
    assert.deepEqual(capturedGenPayload.selectedSectionAnchors, ['ch1-linked-list', 'ch2-stack'])

    // 3. Open lesson with authenticated Figure + Verified Citations
    await page.goto(`${uiUrl}/lesson/${W11_LESSON_1_ID}`)
    await page.getByRole('button', { name: 'Xem toàn bộ' }).click()
    await page.locator('img.lesson-figure-img').waitFor()
    assert.ok(capturedFigureAuthHeader && capturedFigureAuthHeader.startsWith('Bearer '), 'Figure phải tải kèm Bearer token')
    await page.getByText('Nguồn trích dẫn xác thực (1)').waitFor()
    await page.getByText('Đã xác thực').waitFor()
    await page.screenshot({ path: path.join(output, '02-lesson-figures-citations.png'), fullPage: true })

    // 4. Open Hỏi Sopi -> SSE streaming + visualsJson
    await page.getByRole('button', { name: 'Hỏi Sopi', exact: true }).click()
    const tutorDialog = page.locator('dialog[open]')
    await tutorDialog.getByLabel('Tin nhắn').fill('Vẽ sơ đồ con trỏ danh sách liên kết')
    await tutorDialog.getByRole('button', { name: 'Gửi', exact: true }).click()
    await tutorDialog.getByText(/hãy vẽ 2 Node nối nhau/).waitFor()
    await tutorDialog.getByText('Sơ đồ con trỏ', { exact: true }).waitFor()
    await tutorDialog.screenshot({ path: path.join(output, '03-tutor-sse-visuals.png') })
    await tutorDialog.getByRole('button', { name: 'Đóng' }).click()

    // 5. Open /settings -> Learner Memory management (lock & disable)
    await page.goto(`${uiUrl}/settings`)
    await page.getByRole('heading', { name: /Trí nhớ học tập của Sopi/ }).waitFor()
    const firstMemory = page.locator('[aria-label="Quản lý trí nhớ Sopi Tutor"] ul li').first()
    await firstMemory.getByRole('button', { name: 'Khóa ghi chú' }).click()
    await firstMemory.getByText('Đã khóa').waitFor()
    await firstMemory.getByRole('button', { name: 'Tắt ghi chú' }).click()
    await firstMemory.getByText('Đang tắt').waitFor()
    await page.locator('[aria-label="Quản lý trí nhớ Sopi Tutor"]').screenshot({
      path: path.join(output, '04-learner-memory-settings.png'),
    })

    console.log('W11 WAVE3 E2E PASS:', {
      sourceId: capturedGenPayload.sourceId,
      selectedSectionAnchors: capturedGenPayload.selectedSectionAnchors,
      figureHasBearerAuth: Boolean(capturedFigureAuthHeader?.startsWith('Bearer ')),
      stopRouteRegistered: !stopCalled,
    })
  } finally {
    await browser.close()
  }
}

run().catch(error => {
  console.error('W11 WAVE3 E2E FAILED:', error)
  process.exitCode = 1
})
