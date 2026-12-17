import { useState, type FormEvent } from 'react'
import demo from '../../handoff/demo.json'
import { DemoNote, Progress } from '../../shared/ui/primitives'
import { useAuth } from '../auth/auth-context'
import { readPreviewTopic, writePreviewTopic } from '../../shared/demo/previewProfile'

const topicOptions = ['Python cho người mới', 'Kiến trúc Transformer', 'Toán rời rạc', 'Danh sách liên kết']

export function CreateCourse({ fromSource = false }: { fromSource?: boolean }) {
  const auth = useAuth()
  const [topic, setTopic] = useState('')
  const [language, setLanguage] = useState('vi')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (auth.user) writePreviewTopic(auth.user.id, topic.trim())
    window.location.assign('/new/interview')
  }
  return <section className="preview-form-page preview-stack">
    {fromSource && <a href="/preview/new">‹ Quay lại nhập chủ đề</a>}
    <header><h1>{fromSource ? 'Tạo khóa học từ tài liệu' : 'Bạn muốn học gì?'}</h1><p className="muted">{fromSource ? 'Chọn một tài liệu mẫu để xem trước luồng tạo khóa học.' : 'Bắt đầu với chủ đề bất kỳ. Sopi sẽ hỏi vài câu để lên lộ trình phù hợp với bạn.'}</p></header>
    <form className={'preview-stack' + (fromSource ? ' card' : '')} onSubmit={submit}>
      <label className="field">{fromSource ? 'Tên hoặc chủ đề của tài liệu' : 'Chủ đề khóa học'}<input className="input" value={topic} onChange={event => setTopic(event.target.value)} placeholder={fromSource ? 'Để trống để dùng tài liệu mẫu' : 'Ví dụ: Python cho người mới'} required={!fromSource} /></label>
      {fromSource ? <><p className="caption muted">Tài liệu demo: {demo.sources.items[0].title}</p><label><input type="checkbox" required /> Tôi có quyền sử dụng tài liệu cho mục đích học tập.</label></> : <div className="field"><span>Ngôn ngữ bài học</span><div className="preview-chips">{[['vi', 'Tiếng Việt'], ['en', 'English']].map(([code, label]) => <button className={language === code ? 'btn btn-light btn-sm' : 'btn btn-secondary btn-sm'} aria-pressed={language === code} type="button" key={code} onClick={() => setLanguage(code)}>{label}</button>)}</div></div>}
      <button className="btn btn-light btn-block" type="submit" disabled={!fromSource && !topic.trim()}>Bắt đầu</button>
    </form>
    {!fromSource && <><div className="preview-stack"><strong>Gợi ý chủ đề</strong><div className="preview-chips">{topicOptions.map(option => <button className="btn btn-secondary btn-sm" type="button" key={option} onClick={() => setTopic(option)}>{option}</button>)}</div></div><a href="/new/source" className="card">Tạo khóa học từ tài liệu của bạn <span aria-hidden="true">›</span></a></>}
    <DemoNote />
  </section>
}

export function Interview() {
  const questions = demo.interview.structuredQuestions
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const question = questions[step]
  const answer = answers[step] ?? ''
  const selected = answer ? answer.split(' · ') : []
  function choose(option: string) {
    const next = selected.includes(option) ? selected.filter(item => item !== option) : [...selected, option]
    setAnswers({ ...answers, [step]: question.kind === 'multi' ? next.join(' · ') : option })
  }
  return <section className="preview-form-page preview-stack">
    <header className="preview-row"><a href="/preview/new" aria-label="Quay lại">‹</a><h3>Phỏng vấn ngắn</h3><span>{step + 1}/{questions.length}</span></header>
    <Progress value={Math.round((step + 1) / questions.length * 100)} label="Tiến độ phỏng vấn" />
    {questions.slice(0, step).map((previous, index) => <div className="preview-stack" key={previous.prompt}><div className="card"><span className="caption muted">Câu {index + 1}</span><p>{previous.prompt}</p></div><p className="preview-bubble">{answers[index]}</p></div>)}
    <section className="card"><p className="caption muted">Câu {step + 1}</p><h3>{question.prompt}</h3></section>
    {question.kind === 'freeform' || !question.choices?.length ? <label className="field">Câu trả lời<textarea className="input" value={answer} onChange={event => setAnswers({ ...answers, [step]: event.target.value })} /></label> : <div className="preview-options">{question.choices.map(option => <button type="button" key={option} className={'card preview-option' + (selected.includes(option) ? ' is-selected' : '')} aria-pressed={selected.includes(option)} onClick={() => choose(option)}>{option}</button>)}</div>}
    <div className="preview-row"><button type="button" className="btn btn-secondary" disabled={step === 0} onClick={() => setStep(step - 1)}>Câu trước</button><button type="button" className="btn btn-light" disabled={!answer.trim()} onClick={() => { if (step + 1 === questions.length) window.location.assign('/new/proposal'); else setStep(step + 1) }}>Câu tiếp theo</button></div>
    <DemoNote />
  </section>
}

export function Proposal() {
  const proposal = demo.proposal.payload
  const auth = useAuth()
  const [title, setTitle] = useState(() => auth.user ? readPreviewTopic(auth.user.id) ?? proposal.name : proposal.name)
  const [editing, setEditing] = useState(false)
  return <section className="preview-form-page preview-stack">
    <div className="preview-row"><a href="/new/interview" aria-label="Về phỏng vấn">‹</a><strong>Kế hoạch học đã sẵn sàng</strong><button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(!editing)}>{editing ? 'Xong' : 'Chỉnh sửa'}</button></div>
    <section className="card preview-stack"><p className="eyebrow">Kế hoạch học tập</p>{editing ? <label className="field">Tên khóa<input className="input" value={title} onChange={event => { setTitle(event.target.value); if (auth.user) writePreviewTopic(auth.user.id, event.target.value) }} /></label> : <h1>{title || proposal.name}</h1>}<p>{proposal.objective}</p>
      <div className="preview-metrics"><div className="card card-tint"><strong>{proposal.units.length}</strong><span>Chương</span></div><div className="card card-tint"><strong>{proposal.units.flatMap(unit => unit.lessonTitles).length}</strong><span>Bài học</span></div><div className="card card-tint"><strong>{proposal.outcomes.length}</strong><span>Mục tiêu</span></div></div>
      <h3>Kết quả sau khi học</h3><ul>{proposal.outcomes.map(outcome => <li key={outcome}>{outcome}</li>)}</ul>
    </section>
    <section className="card preview-stack"><h2>Lộ trình dự kiến</h2>{proposal.units.map(unit => <details key={unit.title} open><summary>{unit.title}</summary><ol>{unit.lessonTitles.map(title => <li key={title}>{title}</li>)}</ol></details>)}</section>
    <a className="btn btn-light btn-lg" href="/new/generating">Duyệt và tạo khóa học</a><DemoNote>Đề cương minh họa từ gói bàn giao.</DemoNote>
  </section>
}

export function Generating() {
  const { lessonsDone, lessonsTotal } = demo.generation
  return <section className="preview-form-page preview-stack"><header><p className="eyebrow">Tạo khóa học</p><h1>Đang soạn bài học</h1><p className="muted">Sopi đang chuẩn bị nội dung theo đề cương đã duyệt.</p></header>
    <div className="card preview-stack"><Progress value={Math.round(lessonsDone / lessonsTotal * 100)} label="Tiến độ tạo khóa mẫu" /><strong>{lessonsDone}/{lessonsTotal} bài đã sẵn sàng</strong><ul className="preview-list">{['Đọc câu trả lời', 'Chuẩn bị kiến thức nền', 'Lên đề cương', 'Soạn bài học'].map((stage, index) => <li key={stage}>{index < 3 ? '✓' : '•'} {stage}</li>)}</ul></div>
    <a className="btn btn-light" href={'/course/' + demo.courseDetail.id}>Mở khóa học mẫu</a><DemoNote>Trạng thái minh họa. Không chạy tác vụ AI.</DemoNote>
  </section>
}
