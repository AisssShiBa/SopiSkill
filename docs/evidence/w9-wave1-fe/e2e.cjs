const assert = require('node:assert/strict')
const path = require('node:path')
const { chromium } = require('playwright-core')

const UUID_V4 = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i
const TIMESTAMP = '2026-12-22T07:00:00.000Z'

const W9_COURSE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9'
const W9_JOB_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb9'
const W9_MAPPING_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc9'
const W9_LESSON_1_ID = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd9'
const W9_SKILL_1_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee9'
const W9_QUESTION_ID = '66666666-6666-4666-8666-666666666691'
const W9_QV_ID = '77777777-7777-4777-8777-777777777791'
const W9_TUTOR_SESSION_ID = '55555555-5555-4555-8555-555555555591'
const NOTIF_1_ID = '99999999-9999-4999-8999-999999999991'
const NOTIF_2_ID = '99999999-9999-4999-8999-999999999992'

async function run() {
  const output = path.resolve(__dirname)
  const uiUrl = process.env.SOPI_UI_URL || 'http://127.0.0.1:5173'
  const executablePath =
    process.env.CHROMIUM_PATH ||
    '/home/nguyenhuu/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'

  const browser = await chromium.launch({ executablePath })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 960 } })

    let currentDisplayName = 'Học viên Demo'
    let notifications = [
      {
        id: NOTIF_1_ID,
        kind: 'review_due',
        title: 'Kỹ năng cần ôn lại hôm nay',
        body: 'KC-MATH-01 đang đến hạn ôn tập.',
        actionUrl: '/review',
        readAt: null,
        createdAt: TIMESTAMP,
      },
      {
        id: NOTIF_2_ID,
        kind: 'course_ready',
        title: 'Bài 1 đã sẵn sàng',
        body: 'Bạn có thể bắt đầu học ngay.',
        actionUrl: `/lesson/${W9_LESSON_1_ID}`,
        readAt: TIMESTAMP,
        createdAt: TIMESTAMP,
      },
    ]

    // Intercept Wave 1 endpoints (/auth/me PATCH, /me/stats, /notifications)
    await page.route('**/api/v1/auth/me', async route => {
      if (route.request().method() === 'PATCH') {
        const body = route.request().postDataJSON()
        currentDisplayName = body.displayName
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              id: '11111111-1111-4111-8111-111111111101',
              email: 'demo.student@sopiskill.local',
              displayName: currentDisplayName,
              createdAt: TIMESTAMP,
            },
          }),
        })
      }
      return route.continue()
    })

    await page.route('**/api/v1/me/stats', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            streakDays: 6,
            totalXp: 540,
            accuracyPercent: 88,
            totalAttempts: 18,
            milestonesEarned: 2,
            milestonesTotal: 4,
            weekActivity: [
              { date: '2026-12-16', dayOfWeek: 3, xpEarned: 60, isToday: false },
              { date: '2026-12-17', dayOfWeek: 4, xpEarned: 90, isToday: false },
              { date: '2026-12-18', dayOfWeek: 5, xpEarned: 0, isToday: false },
              { date: '2026-12-19', dayOfWeek: 6, xpEarned: 120, isToday: false },
              { date: '2026-12-20', dayOfWeek: 7, xpEarned: 80, isToday: false },
              { date: '2026-12-21', dayOfWeek: 1, xpEarned: 100, isToday: false },
              { date: '2026-12-22', dayOfWeek: 2, xpEarned: 90, isToday: true },
            ],
            milestones: [
              { id: 'm1', title: 'Hoàn thành bài học đầu tiên', earned: true },
              { id: 'm2', title: 'Chuỗi 5 ngày học liên tiếp', earned: true },
              { id: 'm3', title: 'Đạt 1000 XP', earned: false },
            ],
          },
        }),
      })
    })

    await page.route('**/api/v1/notifications**', async route => {
      const url = route.request().url()
      if (url.endsWith('/read-all') && route.request().method() === 'POST') {
        notifications = notifications.map(item => ({ ...item, readAt: item.readAt ?? TIMESTAMP }))
        return route.fulfill({ status: 204 })
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: notifications,
          meta: { page: 1, limit: 20, total: notifications.length, totalPages: 1 },
        }),
      })
    })

    // 1. Live login against PostgreSQL Backend
    await page.goto(uiUrl)
    await page.getByLabel('Email').fill(process.env.SOPI_TEST_EMAIL || 'demo.student@sopiskill.local')
    await page.getByLabel('Mật khẩu').fill(process.env.SOPI_TEST_PASSWORD || 'DemoPassword123!')
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
    await page.getByRole('heading', { name: 'Khóa học của bạn' }).waitFor()

    // Verify real /me/stats on Home (WeekChart + 540 XP + 6 ngày, NO "Xem thử")
    await page.getByText('Hoạt động tuần này', { exact: true }).waitFor()
    await page.getByText(/540 XP trong 7 ngày qua/).waitFor()
    assert.equal(await page.getByText('Hoạt động tuần này · Xem thử').count(), 0)

    // Verify real Notification Bell badge = 1 -> open inbox -> mark all read -> badge gone
    const bellBtn = page.getByRole('button', { name: /Thông báo/ })
    await bellBtn.locator('.preview-unread', { hasText: '1' }).waitFor()
    await bellBtn.click()
    const notifDialog = page.locator('dialog[open]')
    await notifDialog.getByText('Kỹ năng cần ôn lại hôm nay').waitFor()
    await notifDialog.screenshot({ path: path.join(output, '04-notifications-live.png') })
    await notifDialog.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }).click()
    await notifDialog.getByRole('button', { name: 'Đã đánh dấu tất cả' }).waitFor()
    await notifDialog.getByRole('button', { name: 'Đóng' }).click()
    assert.equal(await bellBtn.locator('.preview-unread').count(), 0)

    // 2. Settings PATCH /auth/me -> updates displayName immediately on Home & Profile
    await page.goto(`${uiUrl}/settings`)
    await page.getByLabel('Tên hiển thị').fill('Nguyễn Hữu W9')
    await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
    await page.getByText('Đã cập nhật tên hiển thị.').waitFor()
    await page.getByRole('link', { name: 'Hồ sơ', exact: true }).click()
    await page.getByRole('heading', { name: 'Nguyễn Hữu W9' }).waitFor()
    await page.getByText('88%').waitFor()
    await page.getByText('Chuỗi 5 ngày học liên tiếp').waitFor()
    await page.screenshot({ path: path.join(output, '03-profile-stats-displayname.png') })

    await page.getByRole('link', { name: 'Trang chủ', exact: true }).click()
    await page.getByText('Xin chào, Nguyễn Hữu W9').waitFor()

    // 3. Proposal -> Lesson-1-First -> Code/Plot Blocks -> 2-Try Hint -> Ask Sopi with questionVersionId
    let courseStatus = 'awaiting_approval'
    let lessons = []
    let quizCalls = 0
    let capturedTutorQuestionVersionId = null

    await page.route(`**/api/v1/jobs/${W9_JOB_ID}`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            jobId: W9_JOB_ID,
            courseId: W9_COURSE_ID,
            status: 'succeeded',
            progress: 100,
            finishedAt: TIMESTAMP,
            proposal: {
              lessons: [
                { position: 1, title: 'Hàm bậc hai & Đồ thị Parabol', summary: 'Khảo sát dạng y = ax^2 + b cùng code minh họa.' },
                { position: 2, title: 'Ứng dụng cực trị', summary: 'Tìm điểm cực trị và bài toán tối ưu.' },
              ],
              skills: [
                { skillKey: 'KC-MATH-01', name: 'Khảo sát Parabol', prerequisites: [] },
              ],
            },
          },
        }),
      })
    })

    await page.route(`**/api/v1/courses/${W9_COURSE_ID}`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            id: W9_COURSE_ID,
            title: 'Giải tích trực quan với Parabol',
            description: 'Khóa học minh họa Wave 1: Code, Plot zero-eval & 2-Try Hint',
            status: courseStatus,
            lessonCount: 2,
            createdAt: TIMESTAMP,
            updatedAt: TIMESTAMP,
          },
        }),
      })
    })

    await page.route(`**/api/v1/courses/${W9_COURSE_ID}/lessons`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: lessons }),
      })
    })

    await page.route(`**/api/v1/courses/${W9_COURSE_ID}/approve`, async route => {
      courseStatus = 'generating'
      lessons = [{ id: W9_LESSON_1_ID, courseId: W9_COURSE_ID, title: 'Hàm bậc hai & Đồ thị Parabol', position: 1 }]
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            courseId: W9_COURSE_ID,
            status: 'generating',
            approvedMappingVersionId: W9_MAPPING_ID,
            lessonProgress: { ready: 1, total: 2 },
          },
        }),
      })
    })

    await page.route(`**/api/v1/courses/${W9_COURSE_ID}/skills`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            courseId: W9_COURSE_ID,
            mappingVersionId: W9_MAPPING_ID,
            mappingVersionNumber: 1,
            skills: [{ id: W9_SKILL_1_ID, skillKey: 'KC-MATH-01', name: 'Khảo sát Parabol' }],
            prerequisites: [],
          },
        }),
      })
    })

    await page.route(`**/api/v1/courses/${W9_COURSE_ID}/learner-state`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            courseId: W9_COURSE_ID,
            modelType: 'rule_based',
            modelVersion: 'rule-v1',
            skills: [{ skillId: W9_SKILL_1_ID, skillKey: 'KC-MATH-01', name: 'Khảo sát Parabol', status: 'learning', updatedAt: TIMESTAMP }],
          },
        }),
      })
    })

    await page.route(`**/api/v1/courses/${W9_COURSE_ID}/next-action`, async route => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: null }) })
    })

    await page.route(`**/api/v1/lessons/${W9_LESSON_1_ID}`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            id: W9_LESSON_1_ID,
            courseId: W9_COURSE_ID,
            title: 'Hàm bậc hai & Đồ thị Parabol',
            position: 1,
            content: 'Nội dung fallback',
            blocks: {
              sections: [
                { heading: 'Hình dạng Parabol', body: 'Hệ số $a$ quyết định bề lõm của đồ thị $f(x)=ax^2 + b$.' },
              ],
              takeaway: 'Khi a > 0 đồ thị hướng lên; khi a < 0 đồ thị hướng xuống.',
              terms: [{ term: 'Đỉnh Parabol', definition: 'Điểm cực trị của hàm bậc hai.' }],
              codeExamples: [
                {
                  title: 'Tính giá trị hàm bậc hai',
                  language: 'typescript',
                  code: 'export function parabola(x: number, a = 1, b = 0): number {\n  return a * x * x + b;\n}',
                  caption: 'Hàm thuần tính tọa độ y theo x, a và b.',
                },
              ],
              plots: [
                {
                  title: 'Parabol tương tác',
                  expression: 'a*x^2 + b',
                  xRange: [-4, 4],
                  params: [
                    { name: 'a', min: -3, max: 3, step: 0.5, defaultValue: 1 },
                    { name: 'b', min: -4, max: 4, step: 1, defaultValue: 0 },
                  ],
                  caption: 'Kéo thanh trượt a và b để quan sát biến đổi đồ thị (zero-eval).',
                },
              ],
            },
          },
        }),
      })
    })

    await page.route(`**/api/v1/lessons/${W9_LESSON_1_ID}/questions`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [
            {
              id: W9_QUESTION_ID,
              questionVersionId: W9_QV_ID,
              versionNumber: 1,
              type: 'single_choice',
              prompt: 'Khi hệ số a < 0, đồ thị hàm y = ax^2 hướng về phía nào?',
              options: [
                { id: 'option-a', text: 'Hướng lên trên' },
                { id: 'option-b', text: 'Hướng xuống dưới' },
              ],
            },
          ],
        }),
      })
    })

    await page.route(`**/api/v1/questions/${W9_QUESTION_ID}/attempts`, async route => {
      quizCalls += 1
      assert.match(route.request().headers()['idempotency-key'], UUID_V4)
      if (quizCalls === 1) {
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              attemptId: '88888888-8888-4888-8888-888888888891',
              questionId: W9_QUESTION_ID,
              questionVersionId: W9_QV_ID,
              isCorrect: false,
              correctOptionId: null,
              explanation: null,
              feedback: 'Gợi ý: thử thay x = 2 với a = -1 để xem giá trị y dương hay âm.',
              skill: { id: W9_SKILL_1_ID, skillKey: 'KC-MATH-01', name: 'Khảo sát Parabol' },
              masteryStatus: 'learning',
              attemptNumber: 1,
              solutionRevealed: false,
              submittedAt: TIMESTAMP,
            },
          }),
        })
      }
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            attemptId: '88888888-8888-4888-8888-888888888892',
            questionId: W9_QUESTION_ID,
            questionVersionId: W9_QV_ID,
            isCorrect: false,
            correctOptionId: 'option-b',
            explanation: 'Vì x^2 >= 0 nên khi a < 0 thì ax^2 <= 0, đồ thị hướng xuống dưới.',
            feedback: 'Bạn đã dùng hết 2 lượt thử. Xem đáp án chuẩn và giải thích bên dưới.',
            skill: { id: W9_SKILL_1_ID, skillKey: 'KC-MATH-01', name: 'Khảo sát Parabol' },
            masteryStatus: 'needs_review',
            attemptNumber: 2,
            solutionRevealed: true,
            keyPointChecks: [
              { label: 'Nhận diện dấu của a < 0', matched: true },
              { label: 'Kết luận hướng mở bề lõm', matched: false },
            ],
            submittedAt: TIMESTAMP,
          },
        }),
      })
    })

    await page.route(`**/api/v1/courses/${W9_COURSE_ID}/tutor-sessions`, async route => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          data: { id: W9_TUTOR_SESSION_ID, courseId: W9_COURSE_ID, title: null, createdAt: TIMESTAMP, updatedAt: TIMESTAMP },
        }),
      })
    })

    await page.route(`**/api/v1/tutor-sessions/${W9_TUTOR_SESSION_ID}`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            session: { id: W9_TUTOR_SESSION_ID, courseId: W9_COURSE_ID, title: null, createdAt: TIMESTAMP, updatedAt: TIMESTAMP },
            messages: [],
          },
        }),
      })
    })

    await page.route(`**/api/v1/tutor-sessions/${W9_TUTOR_SESSION_ID}/messages`, async route => {
      const body = route.request().postDataJSON()
      capturedTutorQuestionVersionId = body.questionVersionId ?? null
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            userMessage: { role: 'user', kind: 'chat', content: body.content, createdAt: TIMESTAMP },
            assistantMessage: { role: 'assistant', kind: 'hint', content: 'Hãy thử tính y tại x = 1 và x = -1 khi a = -1 nhé!', createdAt: TIMESTAMP },
          },
        }),
      })
    })

    // Navigate Proposal -> Approve -> Lesson-1-First -> Open Lesson 1
    await page.goto(`${uiUrl}/new/generating/${W9_JOB_ID}`)
    await page.getByRole('button', { name: 'Duyệt khóa học' }).click()
    await page.getByRole('link', { name: /Học ngay Bài 1/ }).click()

    // Switch to step 2 (Code + Plot zero-eval) and interact with slider
    await page.getByRole('button', { name: 'Xem mã nguồn & đồ thị' }).click()
    await page.getByText('Tính giá trị hàm bậc hai').waitFor()
    await page.locator('svg.function-plot-svg polyline.plot-curve').waitFor()
    await page.getByLabel('Tham số a').fill('-2')
    await page.screenshot({ path: path.join(output, '01-code-and-plot-blocks.png') })

    // 2-Try Hint: Try 1 wrong -> hidden answer -> Ask Sopi with questionVersionId -> Try 2 reveals answer + keyPointChecks
    const quizCard = page.locator('[aria-label="Câu hỏi kiểm tra"] article').first()
    await quizCard.getByRole('radio').first().check()
    await quizCard.getByRole('button', { name: 'Nộp đáp án' }).click()
    await quizCard.getByText(/Lần thử 1\/2 — Gợi ý/).waitFor()
    assert.equal(await quizCard.getByText('Đáp án đúng', { exact: true }).count(), 0, 'Lần 1 sai không được lộ đáp án')

    // Click "Hỏi Sopi về câu này" and verify questionVersionId is sent
    await quizCard.getByRole('button', { name: 'Hỏi Sopi về câu này' }).click()
    const tutorDialog = page.locator('dialog[open]')
    await tutorDialog.getByLabel('Tin nhắn').fill('Gợi ý giúp mình câu này')
    await tutorDialog.getByRole('button', { name: 'Gửi', exact: true }).click()
    await tutorDialog.getByText('Hãy thử tính y tại x = 1 và x = -1 khi a = -1 nhé!').waitFor()
    assert.equal(capturedTutorQuestionVersionId, W9_QV_ID, 'Phải truyền questionVersionId khi Hỏi Sopi từ câu Quiz')
    await tutorDialog.getByRole('button', { name: 'Đóng' }).click()

    // Try 2 wrong -> reveals answer, explanation, and keyPointChecks
    await quizCard.getByRole('button', { name: 'Thử lại (lần 2)' }).click()
    await quizCard.getByRole('radio').first().check()
    await quizCard.getByRole('button', { name: 'Nộp đáp án' }).click()
    await quizCard.getByText('Đáp án đúng', { exact: true }).waitFor()
    await quizCard.getByText('Ý cốt lõi đã kiểm tra').waitFor()
    await quizCard.screenshot({ path: path.join(output, '02-quiz-two-try-hint.png') })

    console.log('W9 WAVE1 E2E PASS:', {
      updatedDisplayName: currentDisplayName,
      capturedTutorQuestionVersionId,
      quizCalls,
    })
  } finally {
    await browser.close()
  }
}

run().catch(error => {
  console.error('W9 WAVE1 E2E FAILED:', error)
  process.exitCode = 1
})
