import { useState, type FormEvent } from 'react'
import { createCourseRequestSchema } from '@sopiskill/shared'
import { navigateTo } from '../../shared/navigation'
import { BackLink } from '../../shared/ui/primitives'
import { createDraft } from './api'

export function DraftCourse() {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const parsed = createCourseRequestSchema.safeParse({ title, description: description.trim() || undefined })
    if (!parsed.success) {
      setError('Nhập tên khóa học từ 1 đến 200 ký tự và mô tả tối đa 2000 ký tự.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const draft = await createDraft(parsed.data)
      navigateTo('/course/' + draft.id)
    } catch {
      setError('Chưa tạo được bản nháp. Vui lòng thử lại.')
      setSaving(false)
    }
  }

  return <section className="preview-form-page preview-stack">
    <BackLink href="/new" label="Tạo khóa học" />
    <header>
      <p className="eyebrow">Tạo thủ công</p>
      <h1 className="page-title">Tạo bản nháp khóa học</h1>
    </header>
    <form className="card preview-stack" onSubmit={submit}>
      <label className="field">Tên khóa học<input className="input" required maxLength={200} placeholder="Ví dụ: Cấu trúc dữ liệu căn bản" value={title} onChange={e => setTitle(e.target.value)} /></label>
      <label className="field">Mô tả (tùy chọn)<textarea className="input" rows={4} maxLength={2000} placeholder="Tóm tắt mục tiêu và phạm vi khóa học…" value={description} onChange={e => setDescription(e.target.value)} /></label>
      {error && <p className="card card-wrong" role="alert">{error}</p>}
      <button type="submit" className="btn btn-light btn-lg btn-block" disabled={saving || !title.trim()}>{saving ? 'Đang lưu…' : 'Lưu bản nháp'}</button>
    </form>
    <p className="caption muted">
      Hoặc để Sopi tự xây lộ trình: <a className="link" href="/new/interview">Phỏng vấn tạo khóa bằng AI</a>
    </p>
  </section>
}
