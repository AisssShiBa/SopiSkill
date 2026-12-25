import { useEffect, useState } from 'react'
import { ApiError } from '../../shared/api/client'
import {
  deleteLearnerMemory,
  loadLearnerMemories,
  updateLearnerMemory,
  type LearnerMemoryNoteDTO,
} from './memoryApi'

const LAYER_LABELS: Record<LearnerMemoryNoteDTO['layer'], string> = {
  profile: 'Hồ sơ học tập',
  course_pattern: 'Thói quen theo khóa',
}

export function LearnerMemorySection() {
  const [state, setState] = useState<{
    loaded: boolean
    notes: LearnerMemoryNoteDTO[]
    error: string | null
  }>({ loaded: false, notes: [], error: null })
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    loadLearnerMemories()
      .then(notes => {
        if (!cancelled) setState({ loaded: true, notes, error: null })
      })
      .catch(error => {
        if (!cancelled) {
          setState({
            loaded: true,
            notes: [],
            error:
              error instanceof ApiError && error.status === 404
                ? null
                : error instanceof ApiError
                  ? error.message
                  : 'Chưa tải được trí nhớ học tập của Tutor.',
          })
        }
      })
    return () => { cancelled = true }
  }, [])

  async function handlePatch(
    note: LearnerMemoryNoteDTO,
    patch: { enabled?: boolean; userLocked?: boolean },
  ) {
    if (busyId) return
    setBusyId(note.id)
    setActionError(null)
    try {
      const updated = await updateLearnerMemory(note.id, patch)
      setState(prev => ({
        ...prev,
        notes: prev.notes.map(item => (item.id === updated.id ? updated : item)),
      }))
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : 'Chưa cập nhật được ghi chú.')
    } finally {
      setBusyId(null)
    }
  }

  async function handleDelete(noteId: string) {
    if (busyId) return
    setBusyId(noteId)
    setActionError(null)
    try {
      await deleteLearnerMemory(noteId)
      setState(prev => ({
        ...prev,
        notes: prev.notes.filter(item => item.id !== noteId),
      }))
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : 'Chưa xóa được ghi chú.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="card preview-stack" aria-label="Quản lý trí nhớ Sopi Tutor">
      <div className="preview-row">
        <div>
          <p className="eyebrow">Minh bạch dữ liệu AI</p>
          <h2>Trí nhớ học tập của Sopi (Learner Memory)</h2>
        </div>
        <span className="pill">{state.notes.filter(n => n.enabled).length}/{state.notes.length} đang bật</span>
      </div>
      <p className="caption muted">
        Sopi dùng các ghi chú này để cá nhân hóa gợi ý. Bạn có thể bật/tắt, khóa để hệ thống không tự ghi đè, hoặc xóa bất cứ lúc nào.
      </p>

      {!state.loaded && <p className="muted" role="status">Đang tải ghi chú trí nhớ…</p>}
      {state.error && <p className="card card-wrong" role="alert">{state.error}</p>}
      {actionError && <p className="card card-wrong" role="alert">{actionError}</p>}

      {state.loaded && !state.error && state.notes.length === 0 && (
        <p className="muted">Chưa có ghi chú trí nhớ nào được lưu cho tài khoản của bạn.</p>
      )}

      {state.loaded && state.notes.length > 0 && (
        <ul className="preview-list">
          {state.notes.map(note => {
            const disabled = busyId === note.id
            return (
              <li
                key={note.id}
                className={'card preview-stack' + (note.enabled ? '' : ' memory-disabled')}
              >
                <div className="preview-row">
                  <div className="preview-chips">
                    <span className="pill">{LAYER_LABELS[note.layer]}</span>
                    <span className="caption muted">Độ tin cậy: {Math.round(note.confidence * 100)}%</span>
                    {note.userLocked && <span className="badge">Đã khóa</span>}
                    {!note.enabled && <span className="badge badge-muted">Đang tắt</span>}
                  </div>
                </div>
                <p>{note.content}</p>
                <div className="preview-chips">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={disabled}
                    onClick={() => { void handlePatch(note, { enabled: !note.enabled }) }}
                  >
                    {note.enabled ? 'Tắt ghi chú' : 'Bật lại'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={disabled}
                    onClick={() => { void handlePatch(note, { userLocked: !note.userLocked }) }}
                  >
                    {note.userLocked ? 'Mở khóa' : 'Khóa ghi chú'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={disabled}
                    onClick={() => { void handleDelete(note.id) }}
                  >
                    Xóa
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
