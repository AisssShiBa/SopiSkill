import { useState } from 'react'
import demo from '../../handoff/demo.json'
import Icon from '../../handoff/Icon'
import { MathText } from '../../shared/ui/MathText'
import { DemoNote, Progress } from '../../shared/ui/primitives'
import { useAuth } from '../auth/auth-context'
import { readPreviewCompletion, writePreviewCompletion } from '../../shared/demo/previewProfile'

const lesson = demo.lesson
const orderKey = [1, 2, 3, 4]
type Result = { correct: boolean; label: string }

export function Lesson({ openTutor, openGlossary }: { openTutor: () => void; openGlossary: () => void }) {
  const auth = useAuth()
  const [step, setStep] = useState(0)
  const [choice, setChoice] = useState<number | null>(null)
  const [blank, setBlank] = useState('')
  const [ordered, setOrdered] = useState([3, 1, 4, 2])
  const [results, setResults] = useState<Record<number, Result>>({})
  const block = lesson.blocks[step]
  const last = step === lesson.blocks.length - 1
  const result = results[step]
  const isExercise = block.type === 'mc' || block.type === 'blank' || block.type === 'order'
  const canAdvance = block.type === 'mc' ? choice !== null : block.type === 'blank' ? Boolean(blank.trim()) : true

  function advance() {
    if (isExercise && !result) {
      const correct = block.type === 'mc' ? choice === 1
        : block.type === 'blank' ? /^((√d_?k)|(sqrt\(d_?k\)))$/i.test(blank.replaceAll(/\s/g, ''))
        : ordered.every((id, index) => id === orderKey[index])
      const label = block.type === 'mc' ? 'Trắc nghiệm' : block.type === 'blank' ? 'Điền khuyết' : 'Sắp xếp'
      setResults({ ...results, [step]: { label, correct } })
      return
    }
    if (last) {
      if (auth.user) writePreviewCompletion(auth.user.id, JSON.stringify(Object.values(results)))
      window.location.assign('/lesson/' + lesson.id + '/complete')
      return
    }
    setStep(step + 1)
    window.scrollTo(0, 0)
  }

  function moveItem(index: number, change: number) {
    const next = [...ordered]
    const target = index + change
    const moved = next[index]
    next[index] = next[target]
    next[target] = moved
    setOrdered(next)
  }

  return <article className="lesson-page reading-column">
    <header className="lesson-header"><a href={'/course/' + lesson.courseId} className="btn-icon" aria-label="Thoát bài học"><Icon name="close" /></a><Progress value={Math.round((step + 1) / lesson.blocks.length * 100)} label="Tiến độ bài học" /><span className="lesson-counter">{step + 1}/{lesson.blocks.length}</span><button type="button" className="btn-icon" aria-label="Thuật ngữ" onClick={openGlossary}><Icon name="book" /></button><button type="button" className="btn-icon" aria-label="Hỏi Sopi" onClick={openTutor}><Icon name="chat" /></button></header>
    <section className="lesson-step-panel preview-stack">
      {block.type === 'teach' && <>
        <p className="block-eyebrow">{block.kicker}</p><h1 className="block-title">{block.title}</h1>
        {block.cite && <a className="pill preview-citation" href="#lesson-sources">{block.cite.sourceTitle} · tr. {block.cite.pageNumber}</a>}
        {block.paragraphs?.map(paragraph => <p className="preview-lesson-copy" key={paragraph}><MathText text={paragraph} /></p>)}
        {block.figure && <section className="card"><h3>{block.figure.title}</h3><p className="muted">{block.figure.caption}</p></section>}
        {block.takeaway && <section className="preview-takeaway"><strong>Ghi nhớ nhanh. </strong><MathText text={block.takeaway} /></section>}
        <div className="teach-terms-row preview-chips">{demo.courseGlossary.items.map(term => <button type="button" className="btn btn-secondary" key={term.id} onClick={openGlossary}>{term.term}</button>)}</div>
        <section id="lesson-sources" className="card lesson-citations"><h3 className="lesson-citations-title">Nguồn của bài học</h3>{lesson.citations.map(citation => <div className="preview-stack" key={citation.citationId}><a href={citation.sourceUrl} target="_blank" rel="noreferrer">{citation.sourceTitle} · trang {citation.pageNumber}</a><blockquote>{citation.evidenceText}</blockquote></div>)}</section>
      </>}
      {block.type === 'mc' && <><p className="block-eyebrow">Trắc nghiệm</p><h1 className="block-title"><MathText text={block.question ?? ''} /></h1><fieldset className="preview-options" disabled={Boolean(result)}><legend className="sr-only">Chọn một đáp án</legend>{block.options?.map((option, index) => <label key={option} className={'card preview-option' + (choice === index ? ' is-selected' : '')}><input type="radio" name="answer" checked={choice === index} onChange={() => setChoice(index)} />{option}</label>)}</fieldset></>}
      {block.type === 'blank' && <><p className="block-eyebrow">Điền khuyết</p><h1 className="block-title"><MathText text={block.sentence ?? ''} /></h1><label className="field">Câu trả lời<input className="input" disabled={Boolean(result)} value={blank} onChange={event => setBlank(event.target.value)} /></label></>}
      {block.type === 'order' && <><p className="block-eyebrow">Sắp xếp</p><h1 className="block-title">{block.prompt}</h1><ol className="preview-list">{ordered.map((id, index) => <li className="card preview-row" key={id}><span>{block.items?.find(item => item.id === id)?.text}</span><div className="preview-chips"><button type="button" className="btn btn-secondary btn-sm" disabled={Boolean(result) || index === 0} onClick={() => moveItem(index, -1)} aria-label={'Đưa bước ' + (index + 1) + ' lên'}>↑</button><button type="button" className="btn btn-secondary btn-sm" disabled={Boolean(result) || index === ordered.length - 1} onClick={() => moveItem(index, 1)} aria-label={'Đưa bước ' + (index + 1) + ' xuống'}>↓</button></div></li>)}</ol></>}
      {block.type === 'recap' && <><p className="block-eyebrow">Ôn lại</p><h1 className="block-title">{block.title}</h1><ul className="preview-list">{block.points?.map(point => <li className="card" key={point}><MathText text={point} /></li>)}</ul></>}
      {result && <p role="status" className={'card ' + (result.correct ? 'card-correct' : 'card-wrong')}>{result.correct ? 'Chính xác!' : 'Chưa chính xác. Hãy xem lại phần giải thích ở cuối bài.'}</p>}
    </section>
    <footer className="lesson-bar"><div className="lesson-bar-inner">
      {step > 0 && <button className="lesson-bar-prev" type="button" aria-label="Bước trước" onClick={() => { setStep(step - 1); window.scrollTo(0, 0) }}><Icon name="arrowLeft" /></button>}
      <span className="lesson-bar-spacer" /><button className="lesson-bar-secondary" type="button" aria-label="Hỏi Sopi" onClick={openTutor}><span className="lesson-bar-glyph"><Icon name="chat" /></span><span className="preview-tutor-label">Hỏi Sopi</span></button>
      <button className="btn btn-light btn-lg lesson-bar-primary" type="button" disabled={!canAdvance} onClick={advance}>{last ? 'Hoàn thành' : isExercise && !result ? 'Kiểm tra' : 'Tiếp tục'}</button>
    </div></footer>
  </article>
}

export function LessonComplete() {
  const auth = useAuth()
  const saved = auth.user ? readPreviewCompletion(auth.user.id) : null
  const snapshot = demo.lessonCompleteSnapshot
  const results: Result[] = saved ? JSON.parse(saved) : snapshot.results
  const correct = results.filter(result => result.correct).length
  return <section className="reading-column preview-stack preview-complete">
    <div className="card card-correct preview-stack preview-complete-hero"><Icon name="trophy" size={32} /><p className="eyebrow">Hoàn thành bài học</p><h1>{correct}/{results.length} câu đúng</h1><p>{snapshot.lessonTitle}</p><div className="preview-metrics"><div className="card"><strong>{Math.round(100 * correct / Math.max(1, results.length))}%</strong><span>Độ chính xác</span></div><div className="card"><strong>+{correct * 30}</strong><span>XP mẫu</span></div><div className="card"><strong>{snapshot.rewards.streakDays} ngày</strong><span>Chuỗi học mẫu</span></div></div></div>
    <section className="preview-stack"><h2>Phân tích theo loại câu hỏi</h2>{snapshot.results.map((item, index) => <article className={'lesson-result-row ' + (results[index]?.correct ? 'is-correct' : 'is-wrong')} key={item.index}><span className="lesson-result-mark"><Icon name={results[index]?.correct ? 'check' : 'close'} /></span><div className="lesson-result-body"><p className="lesson-result-label">{item.label}</p><p className="lesson-result-prompt">{item.prompt}</p><p className="lesson-result-solution">{item.solutionText}</p></div></article>)}</section>
    <a className="btn btn-light btn-lg" href={'/course/' + snapshot.courseId}>Về lộ trình</a><DemoNote />
  </section>
}
