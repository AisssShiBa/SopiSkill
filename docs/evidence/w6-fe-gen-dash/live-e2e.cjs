const assert = require('node:assert/strict')
const { mkdtemp } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { chromium } = require('playwright-core')

async function run() {
  const output = await mkdtemp(path.join(tmpdir(), 'sopiskill-live-'))
  console.log('Ảnh Chromium:', output)
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    await page.goto(process.env.SOPI_UI_URL || 'http://127.0.0.1:5173')
    await page.getByLabel('Email').fill(process.env.SOPI_TEST_EMAIL || 'demo.student@sopiskill.local')
    await page.getByLabel('Mật khẩu').fill(process.env.SOPI_TEST_PASSWORD || 'DemoPassword123!')
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
    await page.getByRole('link', { name: 'Tạo khóa học', exact: true }).click()
    await page.getByLabel('Mục tiêu học tập').fill('Hiểu danh sách liên kết đơn trong C++')
    await page.getByLabel('Số bài học').fill('3')

    const [accepted] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/generations') && r.request().method() === 'POST'),
      page.getByRole('button', { name: 'Tạo đề cương' }).click(),
    ])
    if (accepted.status() !== 202) {
      await page.getByRole('alert').waitFor()
      await page.screenshot({ path: path.join(output, 'gen-01-error.png') })
    }
    assert.equal(accepted.status(), 202, 'GEN-01 phải nhận yêu cầu tạo khóa')
    assert.match(accepted.request().headers()['idempotency-key'], /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i)
    const { data: { courseId } } = await accepted.json()
    const review = page.getByRole('button', { name: 'Duyệt khóa học' })
    await review.waitFor({ timeout: 180_000 })
    assert.equal(new URL(page.url()).pathname, '/course/' + courseId)
    await page.getByRole('heading', { name: 'Bài học (3)' }).waitFor()
    await page.getByRole('heading', { name: /^Kỹ năng \([1-9]\d*\)$/ }).waitFor()
    await page.screenshot({ path: path.join(output, 'review.png') })

    const [approved] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/courses/' + courseId + '/approve')),
      review.click(),
    ])
    assert.equal(approved.status(), 200)
    assert.equal((await approved.json()).data.status, 'ready')
    await page.locator('.course-lesson-row').first().click()
    const question = page.locator('[aria-label="Câu hỏi kiểm tra"] article').first()
    await question.getByRole('radio').first().check()
    assert.equal(await question.getByText('Đáp án đúng', { exact: true }).count(), 0)
    const [graded] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/attempts') && r.request().method() === 'POST'),
      question.getByRole('button', { name: 'Nộp đáp án' }).click(),
    ])
    assert.equal(graded.status(), 201)
    const { data } = await graded.json()
    assert.ok(data.correctOptionId && data.explanation, 'QUIZ-02 phải trả đáp án và lời giải')
    const answer = question.locator('p').filter({ has: page.getByText('Đáp án đúng', { exact: true }) })
    await answer.waitFor()
    assert.ok((await answer.innerText()).includes(data.correctOptionId))
    await question.getByText(data.explanation, { exact: true }).waitFor()
    await page.locator('.course-next-title').waitFor()
    await question.screenshot({ path: path.join(output, 'quiz.png') })
    await page.getByRole('link', { name: /Về lộ trình/ }).click()
    await page.getByRole('progressbar', { name: 'Tiến độ thành thạo kỹ năng' }).waitFor()
    const progress = await page.getByText(/\d+\/\d+ kỹ năng thành thạo/).innerText()
    await page.screenshot({ path: path.join(output, 'coursepath.png') })
    await page.getByRole('link', { name: /Khóa học của bạn/ }).click()
    const card = page.locator('.course-card').filter({ has: page.locator('a[href="/course/' + courseId + '"]') })
    await card.getByText(progress, { exact: true }).waitFor()
    await card.screenshot({ path: path.join(output, 'home.png') })
    console.log('PASS', courseId, progress)
  } finally {
    await browser.close()
  }
}

run().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
