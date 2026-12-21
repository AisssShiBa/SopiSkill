const assert = require('node:assert/strict')
const path = require('node:path')
const { chromium } = require('playwright-core')

const UUID_V4 = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i

async function run() {
  const output = path.resolve(__dirname)
  const uiUrl = process.env.SOPI_UI_URL || 'http://127.0.0.1:5175'
  const executablePath =
    process.env.CHROMIUM_PATH ||
    '/home/nguyenhuu/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'

  const browser = await chromium.launch({ executablePath })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const homeLearnerStateCalls = []
    page.on('request', req => {
      if (new URL(page.url() || uiUrl).pathname === '/' && req.url().includes('/learner-state')) {
        homeLearnerStateCalls.push(req.url())
      }
    })

    // 1. Login and verify Home displayName + CourseCard progress without N+1 learner-state
    await page.goto(uiUrl)
    await page.getByLabel('Email').fill(process.env.SOPI_TEST_EMAIL || 'demo.student@sopiskill.local')
    await page.getByLabel('Mật khẩu').fill(process.env.SOPI_TEST_PASSWORD || 'DemoPassword123!')
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()

    await page.getByRole('heading', { name: 'Khóa học của bạn' }).waitFor()
    await page.getByText(/Xin chào,/).waitFor()
    // Sidebar button must say "Hỏi Sopi" without "Xem thử"
    await page.getByRole('button', { name: 'Hỏi Sopi', exact: true }).waitFor()
    assert.equal(await page.getByText('Hỏi Sopi · Xem thử').count(), 0, 'Không còn nhãn Xem thử trên Hỏi Sopi')
    assert.equal(homeLearnerStateCalls.length, 0, 'Home không được gọi N+1 /learner-state')
    await page.screenshot({ path: path.join(output, '01-home-progress.png') })

    // 2. Verify legacy demo lesson (content fallback without blocks)
    await page.goto(`${uiUrl}/lesson/33333333-3333-4333-8333-333333333301`)
    await page.locator('.course-copy').first().waitFor()
    assert.equal(await page.getByRole('button', { name: 'Hỏi Sopi', exact: true }).count(), 1)
    assert.equal(await page.getByText('Hỏi Sopi · Xem thử').count(), 0)

    // 3. Generate a new course via GEN-01 -> GEN-02 -> GEN-03 (with Lesson.blocks)
    await page.goto(`${uiUrl}/new`)
    await page.getByLabel('Mục tiêu học tập').fill('Cấu trúc dữ liệu ngăn xếp và hàng đợi')
    await page.getByLabel('Số bài học').fill('2')

    const [accepted] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/generations') && r.request().method() === 'POST'),
      page.getByRole('button', { name: 'Tạo đề cương' }).click(),
    ])
    assert.equal(accepted.status(), 202, 'GEN-01 phải trả 202')
    assert.match(accepted.request().headers()['idempotency-key'], UUID_V4)
    const { data: { courseId } } = await accepted.json()

    const approveBtn = page.getByRole('button', { name: 'Duyệt khóa học' })
    await approveBtn.waitFor({ timeout: 30_000 })
    assert.equal(new URL(page.url()).pathname, '/course/' + courseId)

    const [approved] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/courses/' + courseId + '/approve')),
      approveBtn.click(),
    ])
    assert.equal(approved.status(), 200)
    assert.equal((await approved.json()).data.status, 'ready')

    // 4. Open Lesson 1 and verify Lesson.blocks step-by-step (sections -> takeaway -> terms)
    await page.locator('.course-lesson-row').first().click()
    await page.getByRole('progressbar', { name: 'Tiến độ đọc bài học' }).waitFor()
    const stepText = await page.getByText(/^Bước 1\/\d+$/).innerText()
    const totalSteps = Number(stepText.split('/')[1])
    assert.ok(totalSteps >= 2, 'Lesson.blocks phải có ít nhất 1 section + bước tổng kết')
    await page.screenshot({ path: path.join(output, '02-lesson-blocks-step1.png') })

    // Walk to the final step (takeaway + terms)
    for (let i = 1; i < totalSteps; i += 1) {
      const nextBtn = page.locator('nav[aria-label="Điều hướng bước học"] button.btn-light')
      await nextBtn.click()
    }
    await page.getByText('Ghi nhớ nhanh.').waitFor()
    await page.screenshot({ path: path.join(output, '03-lesson-blocks-summary.png') })

    // 5. Open Sopi Tutor from Lesson -> TUTOR-01, TUTOR-02, TUTOR-03 with Idempotency-Key
    const [sessionCreated, sessionLoaded] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith(`/courses/${courseId}/tutor-sessions`) && r.request().method() === 'POST'),
      page.waitForResponse(r => /\/tutor-sessions\/[^/]+$/.test(r.url()) && r.request().method() === 'GET'),
      page.getByRole('button', { name: 'Hỏi Sopi', exact: true }).click(),
    ])
    assert.ok([200, 201].includes(sessionCreated.status()), 'TUTOR-01 phải trả 200/201')
    assert.equal(sessionLoaded.status(), 200, 'TUTOR-02 phải trả 200')

    const tutorDialog = page.locator('dialog[open]')
    await tutorDialog.getByLabel('Tin nhắn').fill('Gợi ý giúp mình cách nắm khái niệm chính của bài này')
    const [tutorReply] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/tutor-sessions/') && r.url().endsWith('/messages') && r.request().method() === 'POST'),
      tutorDialog.getByRole('button', { name: 'Gửi', exact: true }).click(),
    ])
    assert.equal(tutorReply.status(), 200, 'TUTOR-03 phải trả 200')
    assert.match(tutorReply.request().headers()['idempotency-key'], UUID_V4)
    const tutorData = (await tutorReply.json()).data
    assert.equal(tutorData.assistantMessage.role, 'assistant')
    await tutorDialog.getByText(tutorData.assistantMessage.content).waitFor()
    assert.equal(await tutorDialog.getByText('Hội thoại minh họa').count(), 0)
    await tutorDialog.screenshot({ path: path.join(output, '04-tutor-live.png') })
    await tutorDialog.getByRole('button', { name: 'Đóng' }).click()

    // 6. Submit Quiz (QUIZ-02) and verify graded answer + explanation
    const question = page.locator('[aria-label="Câu hỏi kiểm tra"] article').first()
    await question.getByRole('radio').first().check()
    const [graded] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/attempts') && r.request().method() === 'POST'),
      question.getByRole('button', { name: 'Nộp đáp án' }).click(),
    ])
    assert.equal(graded.status(), 201)
    const gradedData = (await graded.json()).data
    assert.ok(gradedData.correctOptionId, 'QUIZ-02 trả correctOptionId')
    await question.getByText('Đáp án đúng', { exact: true }).waitFor()
    await question.screenshot({ path: path.join(output, '05-quiz-graded.png') })

    // 7. Open /review and verify real skills from COURSE-02 + LEARN-01 + ADAPT-01
    await page.goto(`${uiUrl}/review`)
    await page.getByRole('heading', { name: 'Ôn tập chủ động' }).waitFor()
    await page.locator('[aria-label="Tổng hợp kỹ năng cần ôn"]').waitFor()
    assert.equal(await page.getByText('Dữ liệu minh họa').count(), 0, '/review không còn DemoNote')
    await page.screenshot({ path: path.join(output, '06-review-live.png') })

    // Click the first practice CTA on /review and verify it jumps to a real lesson
    const firstReviewCta = page.locator('ul.preview-list li a.btn-light').first()
    await firstReviewCta.click()
    await page.waitForURL(/\/lesson\/[a-f0-9-]+$/)

    // 8. Check Profile displayName and Home updated progress/resumeLessonId
    await page.goto(`${uiUrl}/profile`)
    await page.getByText(/Xin chào,/).waitFor()
    await page.screenshot({ path: path.join(output, '07-profile-displayname.png') })

    await page.goto(uiUrl)
    const card = page.locator('.course-card').filter({ has: page.locator(`a[href="/course/${courseId}"]`) })
    await card.getByRole('progressbar', { name: 'Tiến độ khóa học' }).waitFor()
    await card.getByRole('link', { name: 'Tiếp tục học' }).waitFor()
    await page.screenshot({ path: path.join(output, '08-home-after-quiz.png') })

    console.log('E2E PASS:', {
      courseId,
      totalSteps,
      tutorKind: tutorData.assistantMessage.kind,
      quizCorrectOptionId: gradedData.correctOptionId,
      homeLearnerStateCalls: homeLearnerStateCalls.length,
    })
  } finally {
    await browser.close()
  }
}

run().catch(error => {
  console.error('E2E FAILED:', error)
  process.exitCode = 1
})
