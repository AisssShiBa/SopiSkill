const assert = require('node:assert/strict')
const path = require('node:path')
const { chromium } = require('playwright-core')

const UUID_V4 = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i
const TIMESTAMP = '2026-12-22T04:00:00.000Z'

const W8_COURSE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
const W8_JOB_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
const W8_MAPPING_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1'
const W8_LESSON_1_ID = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'
const W8_SKILL_1_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'
const W8_SKILL_2_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2'
const Q_BLANK_ID = '66666666-6666-4666-8666-666666666621'
const Q_SHORT_ID = '66666666-6666-4666-8666-666666666622'
const Q_MATCH_ID = '66666666-6666-4666-8666-666666666623'
const QV_BLANK_ID = '77777777-7777-4777-8777-777777777721'
const QV_SHORT_ID = '77777777-7777-4777-8777-777777777722'
const QV_MATCH_ID = '77777777-7777-4777-8777-777777777723'

async function run() {
  const output = path.resolve(__dirname)
  const uiUrl = process.env.SOPI_UI_URL || 'http://127.0.0.1:5173'
  const executablePath =
    process.env.CHROMIUM_PATH ||
    '/home/nguyenhuu/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'

  const browser = await chromium.launch({ executablePath })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 960 } })

    // PART A: Live Backend + PostgreSQL E2E (Login -> GEN-01/02/03 -> single_choice Quiz)
    await page.goto(uiUrl)
    await page.getByLabel('Email').fill(process.env.SOPI_TEST_EMAIL || 'demo.student@sopiskill.local')
    await page.getByLabel('Mật khẩu').fill(process.env.SOPI_TEST_PASSWORD || 'DemoPassword123!')
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
    await page.getByRole('heading', { name: 'Khóa học của bạn' }).waitFor()

    await page.goto(`${uiUrl}/new`)
    await page.getByLabel('Mục tiêu học tập').fill('Cấu trúc dữ liệu cây nhị phân cơ bản')
    await page.getByLabel('Số bài học').fill('2')
    const [liveGen] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/generations') && r.request().method() === 'POST'),
      page.getByRole('button', { name: 'Tạo đề cương' }).click(),
    ])
    assert.equal(liveGen.status(), 202)
    assert.match(liveGen.request().headers()['idempotency-key'], UUID_V4)
    const { data: { courseId: liveCourseId } } = await liveGen.json()

    const liveApprove = page.getByRole('button', { name: 'Duyệt khóa học' })
    await liveApprove.waitFor({ timeout: 30_000 })
    assert.equal(new URL(page.url()).pathname, `/course/${liveCourseId}`)
    await Promise.all([
      page.waitForResponse(r => r.url().endsWith(`/courses/${liveCourseId}/approve`)),
      liveApprove.click(),
    ])
    await page.locator('.course-lesson-row').first().click()
    const firstQuestion = page.locator('[aria-label="Câu hỏi kiểm tra"] article').first()
    await firstQuestion.getByRole('radio').first().check()
    const [liveQuiz] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/attempts') && r.request().method() === 'POST'),
      firstQuestion.getByRole('button', { name: 'Nộp đáp án' }).click(),
    ])
    assert.equal(liveQuiz.status(), 201)
    await firstQuestion.getByText('Đáp án đúng', { exact: true }).waitFor()
    await page.screenshot({ path: path.join(output, '04-live-backend-e2e.png') })

    // PART B: Contract-verified W8 Proposal -> Lesson-1-First -> Multi-Type Quiz (blank/short/match)
    let w8CourseStatus = 'awaiting_approval'
    let w8Lessons = []

    await page.route(`**/api/v1/jobs/${W8_JOB_ID}`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            jobId: W8_JOB_ID,
            courseId: W8_COURSE_ID,
            status: 'succeeded',
            progress: 100,
            finishedAt: TIMESTAMP,
            proposal: {
              lessons: [
                { position: 1, title: 'Ngăn xếp (Stack) & LIFO', summary: 'Cơ chế vào sau ra trước, thao tác push/pop và độ phức tạp O(1).' },
                { position: 2, title: 'Hàng đợi (Queue) & FIFO', summary: 'Cơ chế vào trước ra trước và ứng dụng duyệt theo chiều rộng.' },
                { position: 3, title: 'So sánh & Chọn cấu trúc', summary: 'Bài tập tình huống chọn Stack hay Queue cho từng bài toán.' },
              ],
              skills: [
                { skillKey: 'KC-DS-01', name: 'Cơ chế Stack (LIFO)', prerequisites: [] },
                { skillKey: 'KC-DS-02', name: 'Cơ chế Queue (FIFO)', prerequisites: ['KC-DS-01'] },
              ],
            },
          },
        }),
      })
    })

    await page.route(`**/api/v1/courses/${W8_COURSE_ID}`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            id: W8_COURSE_ID,
            title: 'Ngăn xếp & Hàng đợi (W8 Proposal)',
            description: 'Khóa học kiểm chứng luồng Proposal → Lesson-1-First → Multi-Type Quiz',
            status: w8CourseStatus,
            lessonCount: 3,
            createdAt: TIMESTAMP,
            updatedAt: TIMESTAMP,
          },
        }),
      })
    })

    await page.route(`**/api/v1/courses/${W8_COURSE_ID}/lessons`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: w8Lessons }),
      })
    })

    await page.route(`**/api/v1/courses/${W8_COURSE_ID}/approve`, async route => {
      w8CourseStatus = 'generating'
      w8Lessons = [
        { id: W8_LESSON_1_ID, courseId: W8_COURSE_ID, title: 'Ngăn xếp (Stack) & LIFO', position: 1 },
      ]
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            courseId: W8_COURSE_ID,
            status: 'generating',
            approvedMappingVersionId: W8_MAPPING_ID,
            lessonProgress: { ready: 1, total: 3 },
          },
        }),
      })
    })

    await page.route(`**/api/v1/courses/${W8_COURSE_ID}/skills`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            courseId: W8_COURSE_ID,
            mappingVersionId: W8_MAPPING_ID,
            mappingVersionNumber: 1,
            skills: [
              { id: W8_SKILL_1_ID, skillKey: 'KC-DS-01', name: 'Cơ chế Stack (LIFO)' },
              { id: W8_SKILL_2_ID, skillKey: 'KC-DS-02', name: 'Cơ chế Queue (FIFO)' },
            ],
            prerequisites: [{ skillId: W8_SKILL_2_ID, prerequisiteSkillId: W8_SKILL_1_ID }],
          },
        }),
      })
    })

    await page.route(`**/api/v1/courses/${W8_COURSE_ID}/learner-state`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            courseId: W8_COURSE_ID,
            modelType: 'rule_based',
            modelVersion: 'rule-v1',
            skills: [
              { skillId: W8_SKILL_1_ID, skillKey: 'KC-DS-01', name: 'Cơ chế Stack (LIFO)', status: 'insufficient_data', updatedAt: TIMESTAMP },
              { skillId: W8_SKILL_2_ID, skillKey: 'KC-DS-02', name: 'Cơ chế Queue (FIFO)', status: 'insufficient_data', updatedAt: TIMESTAMP },
            ],
          },
        }),
      })
    })

    await page.route(`**/api/v1/courses/${W8_COURSE_ID}/next-action`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: null }),
      })
    })

    await page.route(`**/api/v1/lessons/${W8_LESSON_1_ID}`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            id: W8_LESSON_1_ID,
            courseId: W8_COURSE_ID,
            title: 'Ngăn xếp (Stack) & LIFO',
            position: 1,
            content: 'Ngăn xếp hoạt động theo nguyên tắc LIFO.',
            blocks: {
              sections: [
                { heading: 'Nguyên tắc LIFO', body: 'Phần tử thêm vào sau cùng sẽ được lấy ra đầu tiên thông qua push và pop.' },
              ],
              takeaway: 'Stack ưu tiên thao tác ở đỉnh với độ phức tạp O(1).',
              terms: [{ term: 'LIFO', definition: 'Last In, First Out — Vào sau ra trước.' }],
            },
          },
        }),
      })
    })

    await page.route(`**/api/v1/lessons/${W8_LESSON_1_ID}/questions`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [
            {
              id: Q_BLANK_ID,
              questionVersionId: QV_BLANK_ID,
              versionNumber: 1,
              type: 'blank',
              prompt: 'Điền độ phức tạp và nguyên tắc của Stack',
              promptPayload: {
                template: 'Thao tác push trên Stack có độ phức tạp ___ và tuân theo nguyên tắc ___.',
                blankCount: 2,
              },
            },
            {
              id: Q_SHORT_ID,
              questionVersionId: QV_SHORT_ID,
              versionNumber: 1,
              type: 'short',
              prompt: 'Nêu một ứng dụng thực tế tiêu biểu của Stack.',
              promptPayload: { maxLength: 120 },
            },
            {
              id: Q_MATCH_ID,
              questionVersionId: QV_MATCH_ID,
              versionNumber: 1,
              type: 'match',
              prompt: 'Ghép cấu trúc dữ liệu với đặc trưng tương ứng',
              promptPayload: {
                left: [
                  { id: 'l1', text: 'Stack' },
                  { id: 'l2', text: 'Queue' },
                ],
                right: [
                  { id: 'r1', text: 'FIFO (Vào trước ra trước)' },
                  { id: 'r2', text: 'LIFO (Vào sau ra trước)' },
                ],
              },
            },
          ],
        }),
      })
    })

    await page.route('**/api/v1/questions/*/attempts', async route => {
      const url = route.request().url()
      const body = route.request().postDataJSON()
      assert.match(route.request().headers()['idempotency-key'], UUID_V4)
      if (url.includes(Q_BLANK_ID)) {
        assert.equal(body.answer.type, 'blank')
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              attemptId: '88888888-8888-4888-8888-888888888821',
              questionId: Q_BLANK_ID,
              questionVersionId: QV_BLANK_ID,
              isCorrect: true,
              correctOptionId: null,
              explanation: 'Push chỉ thao tác trên đỉnh ngăn xếp nên mất O(1) và tuân theo LIFO.',
              feedback: 'Chính xác! Bạn đã điền đúng cả hai chỗ trống.',
              skill: { id: W8_SKILL_1_ID, skillKey: 'KC-DS-01', name: 'Cơ chế Stack (LIFO)' },
              masteryStatus: 'learning',
              questionType: 'blank',
              correctAnswer: { type: 'blank', answers: [['O(1)'], ['LIFO']] },
              submittedAt: TIMESTAMP,
            },
          }),
        })
      }
      if (url.includes(Q_SHORT_ID)) {
        assert.equal(body.answer.type, 'short')
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              attemptId: '88888888-8888-4888-8888-888888888822',
              questionId: Q_SHORT_ID,
              questionVersionId: QV_SHORT_ID,
              isCorrect: true,
              correctOptionId: null,
              explanation: 'Lịch sử Undo/Redo và Call Stack đều cần truy xuất trạng thái mới nhất trước.',
              feedback: 'Câu trả lời ngắn hợp lệ và sát ý.',
              skill: { id: W8_SKILL_1_ID, skillKey: 'KC-DS-01', name: 'Cơ chế Stack (LIFO)' },
              masteryStatus: 'learning',
              questionType: 'short',
              correctAnswer: { type: 'short', text: 'Quản lý Undo/Redo hoặc Call Stack khi gọi hàm' },
              submittedAt: TIMESTAMP,
            },
          }),
        })
      }
      assert.equal(body.answer.type, 'match')
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            attemptId: '88888888-8888-4888-8888-888888888823',
            questionId: Q_MATCH_ID,
            questionVersionId: QV_MATCH_ID,
            isCorrect: true,
            correctOptionId: null,
            explanation: 'Stack theo LIFO, còn Queue theo FIFO.',
            feedback: 'Bạn đã ghép đúng tất cả các cặp.',
            skill: { id: W8_SKILL_1_ID, skillKey: 'KC-DS-01', name: 'Cơ chế Stack (LIFO)' },
            masteryStatus: 'proficient',
            questionType: 'match',
            correctAnswer: {
              type: 'match',
              pairs: [
                { leftId: 'l1', rightId: 'r2' },
                { leftId: 'l2', rightId: 'r1' },
              ],
            },
            submittedAt: TIMESTAMP,
          },
        }),
      })
    })

    // Open /new/generating/:jobId -> caches Proposal -> redirects to /course/:courseId (awaiting_approval)
    await page.goto(`${uiUrl}/new/generating/${W8_JOB_ID}`)
    await page.getByRole('heading', { name: 'Duyệt đề cương' }).waitFor()
    await page.getByText('Tiên quyết: KC-DS-01').waitFor()
    await page.screenshot({ path: path.join(output, '01-proposal-review.png'), fullPage: true })

    // Approve Proposal -> Lesson-1-First rolling generation (1/3 ready, Bài 1 clickable immediately)
    await page.getByRole('button', { name: 'Duyệt khóa học' }).click()
    await page.getByText('Đang sinh chi tiết bài học (Lesson-1-First)').waitFor()
    await page.getByText('1/3 bài sẵn sàng').waitFor()
    await page.getByText('Bài 2 · Đang sinh nội dung…').waitFor()
    await page.screenshot({ path: path.join(output, '02-lesson-1-first.png'), fullPage: true })

    // Jump straight into Lesson 1 while Lesson 2..3 are still generating!
    await page.getByRole('link', { name: /Học ngay Bài 1/ }).click()
    await page.getByRole('heading', { name: 'Ngăn xếp (Stack) & LIFO' }).waitFor()

    // Fill and submit blank, short, and match questions
    const cards = page.locator('[aria-label="Câu hỏi kiểm tra"] article')
    const blankCard = cards.nth(0)
    await blankCard.getByLabel('Chỗ trống 1').fill('O(1)')
    await blankCard.getByLabel('Chỗ trống 2').fill('LIFO')
    await blankCard.getByRole('button', { name: 'Nộp đáp án' }).click()
    await blankCard.getByText('Chỗ trống 1: O(1)').waitFor()

    const shortCard = cards.nth(1)
    await shortCard.getByLabel('Câu trả lời của bạn').fill('Chức năng Undo/Redo trong trình soạn thảo')
    await shortCard.getByRole('button', { name: 'Nộp đáp án' }).click()
    await shortCard.getByText('Quản lý Undo/Redo hoặc Call Stack khi gọi hàm').waitFor()

    const matchCard = cards.nth(2)
    await matchCard.getByLabel('Ghép mục Stack').selectOption('r2')
    await matchCard.getByLabel('Ghép mục Queue').selectOption('r1')
    await matchCard.getByRole('button', { name: 'Nộp đáp án' }).click()
    await matchCard.getByText('Stack → LIFO (Vào sau ra trước)').waitFor()

    await page.locator('[aria-label="Câu hỏi kiểm tra"]').screenshot({
      path: path.join(output, '03-quiz-blank-short-match.png'),
    })

    console.log('W8 E2E PASS:', {
      liveCourseId,
      w8CourseId: W8_COURSE_ID,
      screenshots: [
        '01-proposal-review.png',
        '02-lesson-1-first.png',
        '03-quiz-blank-short-match.png',
        '04-live-backend-e2e.png',
      ],
    })
  } finally {
    await browser.close()
  }
}

run().catch(error => {
  console.error('W8 E2E FAILED:', error)
  process.exitCode = 1
})
