import { useState, type FormEvent } from 'react'
import { ApiError } from '../../shared/api/client'
import { Brand, Progress } from '../../shared/ui/primitives'
import Icon from '../../handoff/Icon'
import { navigateTo } from '../../shared/navigation'
import { useAuth } from './auth-context'

export function Landing({ toggleTheme, dark }: { toggleTheme: () => void; dark: boolean }) {
  return <div className="landing">
    <header className="landing-header"><div className="landing-wrap landing-header-inner">
      <Brand marketing />
      <nav className="landing-nav" aria-label="Giới thiệu"><a href="#cach-hoc">Cách hoạt động</a><a href="#lo-trinh">So sánh</a><a href="#hoi-dap">Hỏi đáp</a></nav>
      <div className="landing-header-actions"><button type="button" className="landing-theme-btn" onClick={toggleTheme} aria-label="Đổi giao diện"><Icon name={dark ? 'sun' : 'moon'} /></button><a className="btn btn-dark" href="/login">Mở lớp học</a></div>
    </div></header>
    <section className="landing-hero" id="cach-hoc"><div className="landing-wrap landing-hero-grid">
      <div className="landing-hero-copy">
        <p className="eyebrow">Gia sư AI cá nhân</p>
        <h1 className="landing-h1">Học bất cứ điều gì.<br /><span className="landing-accent">Theo cách của bạn.</span></h1>
        <p className="landing-sub">Nói cho SopiSkill biết bạn muốn học điều gì. Hệ thống sẽ hỏi vài câu để tạo một lộ trình riêng, sau đó giúp bạn học từng bước nhỏ.</p>
        <div className="landing-cta-row"><a href="/login" className="btn btn-dark btn-lg">Tạo khóa học đầu tiên</a><a className="landing-cta-note" href="/login">Chưa cần quyết định chủ đề ngay từ đầu.</a></div>
        <div className="landing-sample" id="lo-trinh"><strong className="landing-sample-label">Thử một chủ đề. Nhìn thấy đề cương.</strong><a href="/login" className="landing-prompt">Tôi muốn hiểu cách giải logic hoạt động</a><div className="landing-chips"><a href="/login" className="landing-chip is-active">Danh sách liên kết</a><a href="/login" className="landing-chip">Học từ một tài liệu</a></div></div>
      </div>
      <div className="preview-phone" aria-label="Bản xem trước lộ trình"><strong>Sopi</strong><div className="card"><h3>Cách giải logic hoạt động</h3><p className="caption muted">Lộ trình học của bạn</p></div><div className="card"><span className="eyebrow">Khái niệm cốt lõi</span><h3>Biến và hàm</h3><p className="muted">Học từng bước, áp dụng ngay.</p><a href="/login" className="btn btn-md btn-light btn-block">Tiếp tục</a></div></div>
    </div></section>
    <section className="landing-wrap preview-landing-faq" id="hoi-dap"><h2>Hỏi đáp</h2><details><summary>Tôi có thể thử học ở đâu?</summary><p>Chọn Mở lớp học để đi qua khóa mẫu.</p></details></section>
  </div>
}

export function Login() {
  const [register, setRegister] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const auth = useAuth()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      if (register) {
        if (password !== confirmPassword) {
          setError('Mật khẩu nhập lại chưa khớp.')
          setSubmitting(false)
          return
        }
        await auth.register({ email, password })
        navigateTo('/onboarding')
      } else {
        await auth.login({ email, password })
        navigateTo(auth.consumeRequestedPath())
      }
    } catch (caught) {
      if (caught instanceof ApiError && [400, 401, 409].includes(caught.status)) {
        setError(caught.message)
      } else {
        setError('Không thể kết nối đến máy chủ. Vui lòng thử lại.')
      }
    } finally {
      setSubmitting(false)
    }
  }
  return <main className="auth-shell"><section className="card preview-auth">
    <div className="auth-brand-wrap">
      <Brand />
    </div>
    <h1>{register ? 'Tạo tài khoản mới' : 'Chào mừng trở lại'}</h1>
    <p className="muted">Nói cho Sopi biết bạn muốn học điều gì. Hệ thống sẽ thiết kế lộ trình riêng và đồng hành từng bước.</p>
    <form className="auth-form" onSubmit={submit} noValidate>
      <label className="field">Email<input className="input" type="email" placeholder="ban@sopiskill.test" autoComplete="email" required aria-describedby={error ? 'auth-error' : undefined} value={email} onChange={event => setEmail(event.target.value)} /></label>
      <label className="field">Mật khẩu<input className="input" type="password" placeholder="Tối thiểu 8 ký tự" autoComplete={register ? 'new-password' : 'current-password'} required minLength={8} aria-describedby={error ? 'auth-error' : undefined} value={password} onChange={event => setPassword(event.target.value)} /></label>
      {register && (
        <label className="field">Nhập lại mật khẩu<input className="input" type="password" placeholder="Nhập lại mật khẩu" autoComplete="new-password" required minLength={8} aria-describedby={error ? 'auth-error' : undefined} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} /></label>
      )}
      {error && <p className="auth-error" id="auth-error" role="alert">{error}</p>}
      <button type="submit" className="btn btn-light btn-lg btn-block" disabled={submitting}>{submitting ? 'Đang xử lý…' : register ? 'Đăng ký' : 'Đăng nhập'}</button>
    </form>
    <p className="caption">{register ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'} <button type="button" className="btn-text preview-link" onClick={() => setRegister(!register)}>{register ? 'Đăng nhập' : 'Đăng ký'}</button></p>
  </section></main>
}

const onboarding = [
  ['Vai trò hiện tại của bạn là gì?', 'Sinh viên / Học sinh', 'Kỹ sư phần mềm', 'Sinh viên & Kỹ thuật', 'Nhân viên & Kinh doanh', 'Người học tự do'],
  ['Bạn thích học theo cách nào?', 'Ví dụ trực quan', 'Bài tập thực hành', 'Giải thích từng bước'],
  ['Mục tiêu mỗi ngày của bạn?', '1 bài học', '2 bài học', '3 bài học'],
]

export function Onboarding() {
  const [step, setStep] = useState(0)
  const [choice, setChoice] = useState('')
  const [prompt, ...options] = onboarding[step]
  return <section className="preview-form-page preview-stack onboarding-page">
    <div className="preview-row">
      <p className="eyebrow">Cá nhân hóa trải nghiệm</p>
      <span className="pill">Bước {step + 1}/{onboarding.length}</span>
    </div>
    <h1 className="page-title">Thiết lập lộ trình học của bạn</h1>
    <Progress value={Math.round(((step + 1) / onboarding.length) * 100)} label="Tiến độ thiết lập" />
    <div className="card preview-stack">
      <h2>{prompt}</h2>
      <div className="preview-options">
        {options.map((option, idx) => {
          const selected = choice === option
          return (
            <button
              type="button"
              key={option}
              className={'quiz-option' + (selected ? ' selected' : '')}
              aria-pressed={selected}
              onClick={() => setChoice(option)}
            >
              <span className="option-letter" aria-hidden="true">
                {selected ? '✓' : String.fromCharCode(65 + idx)}
              </span>
              <span>{option}</span>
            </button>
          )
        })}
      </div>
      <div className="preview-row">
        <a className="btn btn-secondary" href="/">Bỏ qua</a>
        <button
          type="button"
          className="btn btn-light"
          disabled={!choice}
          onClick={() => {
            if (step === onboarding.length - 1) navigateTo('/')
            else { setStep(step + 1); setChoice('') }
          }}
        >
          {step === onboarding.length - 1 ? 'Hoàn tất' : 'Tiếp tục'}
        </button>
      </div>
    </div>
  </section>
}
