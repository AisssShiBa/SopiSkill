import { useState, type FormEvent } from 'react'
import demo from '../handoff/demo.json'
import { DemoNote, Dialog } from '../shared/ui/primitives'
import { MathText } from '../shared/ui/MathText'
import type { Overlay } from './AppFrame'
import type { UserPublicDTO } from '@sopiskill/shared'
import { readPreviewAvatar, writePreviewAvatar } from '../shared/demo/previewProfile'

const titles: Record<Overlay, string> = { tutor: 'Sopi', globalTutor: 'Hỏi Sopi', glossary: 'Từ vựng', notifications: 'Thông báo', avatar: 'Đổi ảnh đại diện' }

function Tutor({ global }: { global: boolean }) {
  const [message, setMessage] = useState('')
  const [sent, setSent] = useState<string[]>([])
  const [history, setHistory] = useState(false)
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!message.trim()) return
    setSent([...sent, message.trim()])
    setMessage('')
  }
  return <div className="preview-tutor preview-stack">
    {global && <label className="field">Khóa học<select className="input" defaultValue={demo.courseDetail.id}>{demo.courses.items.map(course => <option key={course.id} value={course.id}>{course.topic}</option>)}</select></label>}
    <label className="field"><span className="sr-only">Hội thoại</span><select className="input" value={history ? 'history' : 'new'} onChange={event => setHistory(event.target.value === 'history')}><option value="new">Hội thoại mới</option><option value="history">{demo.tutorThreads.items[0].title}</option></select></label>
    <p className="muted">Hỏi Sopi về phần đang học. Sopi gợi mở từng bước trong bài.</p>
    {history && demo.tutorThreadDetail.messages.map(item => <p key={item.id} className={item.role === 'user' ? 'preview-bubble' : 'card'}><MathText text={item.content} /></p>)}
    {sent.map((item, index) => <div className="preview-stack" key={index}><p className="preview-bubble">{item}</p><p className="card">Đây là giao diện minh họa. Bạn có thể mở hội thoại mẫu để xem cách Sopi giải thích.</p></div>)}
    <div className="preview-chips"><button className="btn btn-secondary btn-sm" onClick={() => setMessage('Vẽ sơ đồ minh họa')}>Vẽ đồ thị / sơ đồ minh họa</button><button className="btn btn-secondary btn-sm" onClick={() => setMessage('Giải thích trong 30 giây')}>Giải thích trong 30 giây</button></div>
    <form className="preview-row" onSubmit={send}><input className="input" value={message} onChange={event => setMessage(event.target.value)} placeholder="Hỏi Sopi về phần này…" aria-label="Tin nhắn" /><button type="submit" className="btn btn-light" disabled={!message.trim()}>Gửi</button></form>
    <DemoNote>Hội thoại minh họa</DemoNote>
  </div>
}

export function Overlays({ overlay, close, user }: { overlay: Overlay; close: () => void; user: UserPublicDTO }) {
  const [readAll, setReadAll] = useState(false)
  const [avatar, setAvatar] = useState(() => readPreviewAvatar(user.id) || '★')
  return <Dialog title={titles[overlay]} onClose={close} dock={overlay === 'tutor'}>
    {overlay === 'glossary' && <ul className="preview-list">{demo.courseGlossary.items.map(term => <li className="card preview-stack" key={term.id}><h3>{term.term}</h3><p>{term.definition}</p><p className="caption muted">{term.example}</p><a href={'/lesson/' + demo.lesson.id}>{term.lessonTitle}</a></li>)}</ul>}
    {(overlay === 'tutor' || overlay === 'globalTutor') && <Tutor global={overlay === 'globalTutor'} />}
    {overlay === 'notifications' && <section className="preview-stack"><button className="btn btn-secondary" onClick={() => setReadAll(true)} disabled={readAll}>{readAll ? 'Đã đánh dấu tất cả' : 'Đánh dấu tất cả đã đọc'}</button>{demo.notificationInbox.items.map(item => <a className="card preview-stack" key={item.id} href={item.actionUrl}><strong>{!readAll && !item.read ? '• ' : ''}{item.title}</strong><p className="muted">{item.body}</p></a>)}</section>}
    {overlay === 'avatar' && <div className="preview-stack"><div className="preview-chips">{['★', '☺', '✦', '✿', '♥'].map(symbol => <button className={'btn ' + (symbol === avatar ? 'btn-light' : 'btn-secondary')} type="button" key={symbol} aria-pressed={symbol === avatar} onClick={() => setAvatar(symbol)}>{symbol}</button>)}</div><button className="btn btn-light" onClick={() => { writePreviewAvatar(user.id, avatar); close() }}>Lưu ảnh đại diện</button></div>}
  </Dialog>
}
