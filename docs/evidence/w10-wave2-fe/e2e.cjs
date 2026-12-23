const assert = require('node:assert/strict')
const path = require('node:path')
const { chromium } = require('playwright-core')

const UUID_V4 = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i
const TIMESTAMP = '2026-12-23T08:00:00.000Z'
const NEXT_DUE = '2026-12-30T08:00:00.000Z'

const DEMO_COURSE_ID = '22222222-2222-4222-8222-222222222201'
const DEMO_LESSON_1_ID = '33333333-3333-4333-8333-333333333301'
const DEMO_SKILL_1_ID = '44444444-4444-4444-8444-444444444401'
const DEMO_SKILL_2_ID = '44444444-4444-4444-8444-444444444402'
const REVIEW_CARD_ID = '55555555-5555-4555-8555-555555555521'
const REVIEW_QUESTION_ID = '66666666-6666-4666-8666-666666666621'
const REVIEW_QV_ID = '77777777-7777-4777-8777-777777777721'
const TUTOR_SESSION_ID = '55555555-5555-4555-8555-555555555529'

async function run() {
  const output = path.resolve(__dirname)
  const uiUrl = process.env.SOPI_UI_URL || 'http://127.0.0.1:5173'
  const executablePath =
    process.env.CHROMIUM_PATH ||
    '/home/nguyenhuu/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'

  const browser = await chromium.launch({ executablePath })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 960 } })

    // 1. Live Login & Quiz submission verifying REAL durationMs + hintMode='two_try' against live W9 Backend!
    await page.goto(uiUrl)
    await page.getByLabel('Email').fill(process.env.SOPI_TEST_EMAIL || 'demo.student@sopiskill.local')
    await page.getByLabel('Mật khẩu').fill(process.env.SOPI_TEST_PASSWORD || 'DemoPassword123!')
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
    await page.getByRole('heading', { name: 'Khóa học của bạn' }).waitFor()

    await page.goto(`${uiUrl}/lesson/${DEMO_LESSON_1_ID}`)
    const quizCard = page.locator('[aria-label="Câu hỏi kiểm tra"] article').first()
    await quizCard.getByRole('radio').first().waitFor()
    await page.waitForTimeout(250)
    await quizCard.getByRole('radio').first().check()

    const [quizRes] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/attempts') && r.request().method() === 'POST'),
      quizCard.getByRole('button', { name: 'Nộp đáp án' }).click(),
    ])
    assert.equal(quizRes.status(), 201, 'Live QUIZ-02 phải chấp nhận durationMs + hintMode=two_try')
    const sentQuizBody = quizRes.request().postDataJSON()
    assert.equal(sentQuizBody.hintMode, 'two_try', 'Quiz phải gửi hintMode=two_try')
    assert.equal(typeof sentQuizBody.durationMs, 'number', 'Quiz phải gửi durationMs thực tế')
    assert.ok(sentQuizBody.durationMs >= 100 && sentQuizBody.durationMs <= 3_600_000, 'durationMs hợp lệ')
    await quizCard.screenshot({ path: path.join(output, '01-quiz-duration-two-try.png') })

    // 2. Contract-verified Wave 2 routes (/reviews/due, /reviews/:cardId/submit, /me/knowledge-map)
    let reviewSubmitted = false
    let capturedReviewBody = null
    let capturedMistakeTutorQv = null

    await page.route('**/api/v1/reviews/due**', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [
            {
              cardId: REVIEW_CARD_ID,
              skillId: DEMO_SKILL_1_ID,
              skillName: 'Cấu trúc Node & Con trỏ next',
              state: 'relearning',
              dueAt: TIMESTAMP,
              stability: 2.4,
              difficulty: 5.1,
              question: {
                id: REVIEW_QUESTION_ID,
                questionVersionId: REVIEW_QV_ID,
                versionNumber: 1,
                type: 'single_choice',
                prompt: 'Con trỏ next của Node cuối cùng trong danh sách liên kết đơn trỏ tới đâu?',
                options: [
                  { id: 'option-a', text: 'Node đầu tiên (head)' },
                  { id: 'option-b', text: 'null / nullptr' },
                ],
              },
            },
          ],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        }),
      })
    })

    await page.route(`**/api/v1/reviews/${REVIEW_CARD_ID}/submit`, async route => {
      assert.match(route.request().headers()['idempotency-key'], UUID_V4)
      capturedReviewBody = route.request().postDataJSON()
      reviewSubmitted = true
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            correct: true,
            rating: 'good',
            nextDueAt: NEXT_DUE,
            stability: 5.8,
            difficulty: 4.7,
            scheduledDays: 7,
            mistakeResolved: true,
          },
        }),
      })
    })

    await page.route('**/api/v1/me/knowledge-map**', async route => {
      const url = new URL(route.request().url())
      const cid = url.searchParams.get('courseId') || DEMO_COURSE_ID
      if (cid !== DEMO_COURSE_ID) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: { courseId: cid, modelType: 'bayesian_fsrs6', modelVersion: 'fsrs6-v1', skills: [] },
          }),
        })
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            courseId: DEMO_COURSE_ID,
            modelType: 'bayesian_fsrs6',
            modelVersion: 'fsrs6-v1',
            skills: [
              {
                skillId: DEMO_SKILL_1_ID,
                skillKey: 'KC-LL-01',
                name: 'Cấu trúc Node & Con trỏ next',
                courseId: DEMO_COURSE_ID,
                pHat: 0.78,
                retrievability: 0.86,
                masteryStatus: 'proficient',
                lastReviewAt: TIMESTAMP,
                nextDueAt: NEXT_DUE,
                openMistakes: [
                  { questionVersionId: REVIEW_QV_ID, occurrenceCount: 2, lastWrongAt: TIMESTAMP },
                ],
              },
              {
                skillId: DEMO_SKILL_2_ID,
                skillKey: 'KC-LL-02',
                name: 'Duyệt danh sách liên kết',
                courseId: DEMO_COURSE_ID,
                pHat: 0.44,
                retrievability: 0.58,
                masteryStatus: 'needs_review',
                lastReviewAt: TIMESTAMP,
                nextDueAt: TIMESTAMP,
                openMistakes: [],
              },
            ],
          },
        }),
      })
    })

    await page.route(`**/api/v1/courses/${DEMO_COURSE_ID}/tutor-sessions`, async route => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          data: { id: TUTOR_SESSION_ID, courseId: DEMO_COURSE_ID, title: null, createdAt: TIMESTAMP, updatedAt: TIMESTAMP },
        }),
      })
    })

    await page.route(`**/api/v1/tutor-sessions/${TUTOR_SESSION_ID}`, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            session: { id: TUTOR_SESSION_ID, courseId: DEMO_COURSE_ID, title: null, createdAt: TIMESTAMP, updatedAt: TIMESTAMP },
            messages: [],
          },
        }),
      })
    })

    await page.route(`**/api/v1/tutor-sessions/${TUTOR_SESSION_ID}/messages`, async route => {
      const body = route.request().postDataJSON()
      capturedMistakeTutorQv = body.questionVersionId ?? null
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            userMessage: { role: 'user', kind: 'chat', content: body.content, createdAt: TIMESTAMP },
            assistantMessage: { role: 'assistant', kind: 'hint', content: 'Hãy nhớ Node cuối cùng không còn phần tử nào phía sau nên next phải mang giá trị null.', createdAt: TIMESTAMP },
          },
        }),
      })
    })

    // 3. Open /review -> Active Recall FSRS-6 due card submit
    await page.goto(`${uiUrl}/review`)
    await page.getByRole('heading', { name: /Thẻ ôn tập đến hạn \(1\)/ }).waitFor()
    const dueCard = page.locator('[aria-label="Thẻ ôn tập Active Recall đến hạn"] article').first()
    await dueCard.getByLabel('null / nullptr').check()
    await dueCard.getByRole('button', { name: 'Nộp bài ôn tập' }).click()
    await dueCard.getByText('FSRS-6: Tốt').waitFor()
    await dueCard.getByText('Đã khắc phục lỗi sai').waitFor()
    assert.equal(reviewSubmitted, true)
    assert.equal(capturedReviewBody.hintMode, 'two_try')
    assert.equal(typeof capturedReviewBody.durationMs, 'number')
    await page.screenshot({ path: path.join(output, '02-review-fsrs6-active-recall.png') })

    // 4. Switch to Tab OLM (Knowledge Map) -> verify p_hat & R(t) meters
    await page.getByRole('tab', { name: 'Bản đồ tri thức (OLM)' }).click()
    await page.getByText('bayesian_fsrs6 · fsrs6-v1').first().waitFor()
    await page.getByText('78%').waitFor()
    await page.getByText('86%').waitFor()
    await page.screenshot({ path: path.join(output, '03-olm-knowledge-map.png') })

    // 5. Switch to Tab Sổ lỗi sai (learner_mistakes) -> verify Ask Sopi passes questionVersionId + Practice button
    await page.getByRole('tab', { name: /Sổ lỗi sai/ }).click()
    await page.getByText('Sai 2 lần').waitFor()
    await page.screenshot({ path: path.join(output, '04-mistakes-book.png') })

    await page.getByRole('button', { name: 'Hỏi Sopi về lỗi này' }).click()
    const tutorDialog = page.locator('dialog[open]')
    await tutorDialog.getByLabel('Tin nhắn').fill('Tại sao câu này mình hay sai?')
    await tutorDialog.getByRole('button', { name: 'Gửi', exact: true }).click()
    await tutorDialog.getByText(/Node cuối cùng không còn phần tử nào phía sau/).waitFor()
    assert.equal(capturedMistakeTutorQv, REVIEW_QV_ID, 'Hỏi Sopi từ Sổ lỗi sai phải truyền questionVersionId')
    await tutorDialog.getByRole('button', { name: 'Đóng' }).click()

    console.log('W10 WAVE2 E2E PASS:', {
      quizDurationMs: sentQuizBody.durationMs,
      quizHintMode: sentQuizBody.hintMode,
      reviewDurationMs: capturedReviewBody.durationMs,
      capturedMistakeTutorQv,
    })
  } finally {
    await browser.close()
  }
}

run().catch(error => {
  console.error('W10 WAVE2 E2E FAILED:', error)
  process.exitCode = 1
})
