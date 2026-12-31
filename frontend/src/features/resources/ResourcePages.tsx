import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import * as z from 'zod'
import Icon from '../../handoff/Icon'
import { readDraft, writeDraft } from '../courses/generationDraft'
import { ApiError } from '../../shared/api/client'
import { navigateTo } from '../../shared/navigation'
import { generateIdempotencyKey } from '../learning/api'
import {
  ALLOWED_SOURCE_EXTENSIONS,
  deleteSource,
  discoverPublicSources,
  listSources,
  loadSourceDetail,
  requestSourceUpload,
  saveSelectedSourceContext,
  triggerSourceIngest,
  uploadFileToPresignedUrl,
  validateSourceFile,
  type SourceItemDTO,
} from './api'

const STATUS_LABELS: Record<SourceItemDTO['status'], string> = {
  uploaded: 'Đã tải lên',
  ingesting: 'Đang trích xuất & lập chỉ mục…',
  ready: 'Sẵn sàng',
  failed: 'Trích xuất thất bại',
}

const selectionSchema = z.strictObject({
  expanded: z.string().nullable(), anchors: z.record(z.string(), z.array(z.string())), tab: z.enum(['mine', 'public']),
})

export function Sources({ userId }: { userId: string }) {
  const selectionKey = 'sopiskill.sections.' + userId
  const [saved] = useState(() => readDraft(selectionKey, selectionSchema))
  const [tab, setTab] = useState<'mine' | 'public'>(saved?.tab ?? 'mine')
  const [sources, setSources] = useState<SourceItemDTO[]>([])
  const [publicSources, setPublicSources] = useState<SourceItemDTO[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [customTitle, setCustomTitle] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadStatus, setUploadStatus] = useState<string | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [busySourceId, setBusySourceId] = useState<string | null>(null)
  const [itemError, setItemError] = useState<string | null>(null)

  const [expandedSourceId, setExpandedSourceId] = useState<string | null>(saved?.expanded ?? null)
  const [selectedAnchorsBySource, setSelectedAnchorsBySource] = useState<Record<string, string[]>>(saved?.anchors ?? {})
  useEffect(() => {
    writeDraft(selectionKey, { expanded: expandedSourceId, anchors: selectedAnchorsBySource, tab })
  }, [selectionKey, expandedSourceId, selectedAnchorsBySource, tab])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      listSources(1, 20),
      discoverPublicSources().catch(() => [] as SourceItemDTO[]),
    ])
      .then(([mine, pub]) => {
        if (cancelled) return
        setSources(mine)
        setPublicSources(pub)
        setLoadError(null)
        setLoading(false)
      })
      .catch(error => {
        if (cancelled) return
        setLoadError(
          error instanceof ApiError
            ? error.message
            : 'Chưa tải được danh sách tài liệu nguồn.',
        )
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [refreshTick])

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null
    setUploadError(null)
    setUploadStatus(null)
    if (!file) {
      setSelectedFile(null)
      return
    }
    const validation = validateSourceFile(file)
    if (!validation.ok) {
      setSelectedFile(null)
      setUploadError(validation.error)
      return
    }
    setSelectedFile(file)
    if (!customTitle.trim()) {
      setCustomTitle(validation.title)
    }
  }

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedFile || uploading) return
    const validation = validateSourceFile(selectedFile)
    if (!validation.ok) {
      setUploadError(validation.error)
      return
    }

    setUploading(true)
    setUploadError(null)
    setUploadStatus('Đang xin liên kết tải lên…')
    try {
      const upload = await requestSourceUpload({
        title: customTitle.trim() || validation.title,
        sourceType: validation.sourceType,
        byteSize: selectedFile.size,
        contentType: selectedFile.type || undefined,
      })

      setUploadStatus('Đang tải tài liệu lên kho lưu trữ…')
      await uploadFileToPresignedUrl(upload.uploadUrl, selectedFile, upload.headers)

      setUploadStatus('Đang kích hoạt trích xuất mục lục (sourceBrief)…')
      await triggerSourceIngest(upload.sourceId, generateIdempotencyKey())

      // Poll once quickly in case mock/fast ingest finishes immediately
      const detail = await loadSourceDetail(upload.sourceId).catch(() => null)
      setUploadStatus(
        detail?.status === 'ready'
          ? 'Đã trích xuất xong! Bạn có thể tick chọn chương/mục bên dưới.'
          : 'Đã gửi tài liệu vào hàng đợi trích xuất.',
      )
      setSelectedFile(null)
      setCustomTitle('')
      setExpandedSourceId(upload.sourceId)
      setRefreshTick(tick => tick + 1)
    } catch (error) {
      setUploadError(
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : 'Chưa tải lên được tài liệu. Vui lòng thử lại.',
      )
      setUploadStatus(null)
      setRefreshTick(tick => tick + 1)
    } finally {
      setUploading(false)
    }
  }

  function toggleSection(sourceId: string, anchor: string) {
    setSelectedAnchorsBySource(prev => {
      const current = prev[sourceId] ?? []
      const next = current.includes(anchor)
        ? current.filter(item => item !== anchor)
        : [...current, anchor]
      return { ...prev, [sourceId]: next }
    })
  }

  function handleCreateCourseFromSource(source: SourceItemDTO) {
    const selectedSectionAnchors = selectedAnchorsBySource[source.id] ?? []
    saveSelectedSourceContext(userId, {
      sourceId: source.id,
      sourceTitle: source.title,
      selectedSectionAnchors,
    })
    navigateTo('/new/interview')
  }

  const activeList = tab === 'mine' ? sources : publicSources

  return (
    <section className="preview-form-page preview-stack">
      <header className="preview-row">
        <div>
          <p className="eyebrow">Thư viện &amp; Verified RAG</p>
          <h1 className="page-title">Tài liệu học tập</h1>
        </div>
        <a className="btn btn-secondary btn-sm" href="/">
          <Icon name="arrowLeft" size={16} /> Trang chủ
        </a>
      </header>

      <form className="card preview-stack" onSubmit={event => { void handleUpload(event) }}>
        <div className="upload-header">
          <span className="source-type-badge" aria-hidden="true">
            <Icon name="file" size={20} />
          </span>
          <div>
            <h2>Tải lên tài liệu học tập</h2>
            <p className="caption muted">
              Hỗ trợ {ALLOWED_SOURCE_EXTENSIONS.map(ext => `.${ext}`).join(', ')} (tối đa 25 MB). Sau khi trích xuất, bạn có thể chọn đúng chương/mục để tạo khóa học.
            </p>
          </div>
        </div>
        <label className="upload-dropzone">
          <span className="upload-dropzone-title">
            {selectedFile ? selectedFile.name : 'Chọn tệp PDF, DOCX, EPUB, Markdown hoặc TXT'}
          </span>
          <span className="caption muted">
            {selectedFile
              ? `${Math.max(1, Math.round(selectedFile.size / 1024))} KB · Bấm để đổi tệp khác`
              : 'Nhấn để chọn tệp từ máy tính'}
          </span>
          <input
            className="sr-only"
            type="file"
            accept=".pdf,.docx,.epub,.md,.txt"
            disabled={uploading}
            onChange={handleFileChange}
          />
        </label>
        <label className="field">
          Tên tài liệu
          <input
            className="input"
            type="text"
            maxLength={200}
            placeholder="Ví dụ: Giáo trình Cấu trúc dữ liệu & Giải thuật"
            disabled={uploading}
            value={customTitle}
            onChange={event => setCustomTitle(event.target.value)}
          />
        </label>
        {uploadError && <p className="card card-wrong" role="alert">{uploadError}</p>}
        {uploadStatus && <p className="card card-correct" role="status">{uploadStatus}</p>}
        <div>
          <button type="submit" className="btn btn-light" disabled={!selectedFile || uploading}>
            {uploading ? 'Đang xử lý…' : 'Tải lên & Trích xuất mục lục'}
          </button>
        </div>
      </form>

      <div
        className="preview-chips"
        role="tablist"
        aria-label="Phân loại tài liệu"
        onKeyDown={event => {
          if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
            event.preventDefault()
            const nextIdx = tab === 'mine' ? 1 : 0
            setTab(nextIdx === 0 ? 'mine' : 'public')
            event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIdx]?.focus()
          }
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'mine'}
          className={'btn btn-sm ' + (tab === 'mine' ? 'btn-light' : 'btn-secondary')}
          onClick={() => setTab('mine')}
        >
          Tài liệu của tôi ({sources.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'public'}
          className={'btn btn-sm ' + (tab === 'public' ? 'btn-light' : 'btn-secondary')}
          onClick={() => setTab('public')}
        >
          Thư viện mở ({publicSources.length})
        </button>
      </div>

      {loading && <p className="muted" role="status">Đang tải danh sách tài liệu…</p>}
      {loadError && (
        <div className="card card-wrong preview-stack" role="alert">
          <p>{loadError}</p>
          <div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setLoading(true)
                setLoadError(null)
                setRefreshTick(tick => tick + 1)
              }}
            >
              Thử lại
            </button>
          </div>
        </div>
      )}
      {itemError && <p className="card card-wrong" role="alert">{itemError}</p>}

      {!loading && !loadError && activeList.length === 0 && (
        <p className="card muted">
          {tab === 'mine'
            ? 'Bạn chưa tải lên tài liệu nào. Hãy chọn tệp ở trên để bắt đầu.'
            : 'Chưa có tài liệu nào trong thư viện mở.'}
        </p>
      )}

      {!loading && !loadError && activeList.map(source => {
        const expanded = expandedSourceId === source.id
        const sections = source.briefJson?.sections ?? []
        const chosen = selectedAnchorsBySource[source.id] ?? []
        const statusBadgeClass =
          source.status === 'ready'
            ? 'badge badge-success'
            : source.status === 'failed'
              ? 'badge badge-danger'
              : 'badge badge-muted'

        return (
          <article className="card preview-stack" key={source.id}>
            <div className="preview-row">
              <div className="source-card-head">
                <span className="source-type-badge" aria-hidden="true">
                  {source.sourceType.toUpperCase()}
                </span>
                <div className="preview-stack" style={{ gap: '2px' }}>
                  <h3>{source.title}</h3>
                  <div className="preview-chips">
                    <span className={statusBadgeClass}>{STATUS_LABELS[source.status]}</span>
                    {sections.length > 0 && (
                      <span className="caption muted">{sections.length} chương/mục</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {source.briefJson?.summary && <p className="muted">{source.briefJson.summary}</p>}

            {source.status === 'ready' && (
              <div className="preview-stack">
                {sections.length > 0 && (
                  <>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setExpandedSourceId(expanded ? null : source.id)}
                    >
                      {expanded
                        ? 'Ẩn mục lục'
                        : `Chọn chương/mục (${chosen.length}/${sections.length} đã chọn)`}
                    </button>

                    {expanded && (
                      <fieldset className="preview-options">
                        <legend className="sr-only">Chọn chương mục cho {source.title}</legend>
                        {sections.map(section => {
                          const checked = chosen.includes(section.anchor)
                          const pageHint =
                            section.pageStart != null
                              ? section.pageEnd && section.pageEnd !== section.pageStart
                                ? ` · tr. ${section.pageStart}–${section.pageEnd}`
                                : ` · tr. ${section.pageStart}`
                              : ''
                          return (
                            <label
                              key={section.anchor}
                              className={'quiz-option' + (checked ? ' selected' : '')}
                            >
                              <input
                                className="sr-only"
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleSection(source.id, section.anchor)}
                              />
                              <span className="option-letter" aria-hidden="true">
                                {checked ? '✓' : '·'}
                              </span>
                              <span>
                                <strong>{section.title}</strong>
                                {pageHint && <span className="caption muted">{pageHint}</span>}
                              </span>
                            </label>
                          )
                        })}
                      </fieldset>
                    )}
                  </>
                )}

                <div className="preview-chips">
                  <button
                    type="button"
                    className="btn btn-light btn-sm"
                    onClick={() => handleCreateCourseFromSource(source)}
                  >
                    <Icon name="sparkle" size={15} />
                    Tạo khóa học từ tài liệu này
                    {chosen.length > 0 ? ` (${chosen.length} mục)` : ''}
                  </button>
                </div>
              </div>
            )}

            {tab === 'mine' && (source.status === 'failed' || source.status === 'uploaded') && (
              <div className="preview-chips">
                <button
                  type="button"
                  className="btn btn-light btn-sm"
                  disabled={busySourceId === source.id}
                  onClick={async () => {
                    setBusySourceId(source.id)
                    setItemError(null)
                    try {
                      await triggerSourceIngest(source.id, generateIdempotencyKey())
                      setRefreshTick(tick => tick + 1)
                    } catch (error) {
                      setItemError(
                        error instanceof ApiError
                          ? error.message
                          : 'Chưa thể thử lại trích xuất tài liệu. Vui lòng thử lại.',
                      )
                    } finally {
                      setBusySourceId(null)
                    }
                  }}
                >
                  {busySourceId === source.id ? 'Đang trích xuất…' : 'Thử lại trích xuất'}
                </button>
              </div>
            )}

            {tab === 'mine' && (
              <div className="preview-chips">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busySourceId === source.id}
                  onClick={async () => {
                    setBusySourceId(source.id)
                    setItemError(null)
                    try {
                      await deleteSource(source.id)
                      setSources(prev => prev.filter(item => item.id !== source.id))
                    } catch (error) {
                      setItemError(
                        error instanceof ApiError
                          ? error.message
                          : 'Chưa xóa được tài liệu. Vui lòng thử lại.',
                      )
                    } finally {
                      setBusySourceId(null)
                    }
                  }}
                >
                  {busySourceId === source.id ? 'Đang xóa…' : 'Xóa tài liệu'}
                </button>
              </div>
            )}
          </article>
        )
      })}
    </section>
  )
}
