import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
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

export function Sources() {
  const [tab, setTab] = useState<'mine' | 'public'>('mine')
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

  const [expandedSourceId, setExpandedSourceId] = useState<string | null>(null)
  const [selectedAnchorsBySource, setSelectedAnchorsBySource] = useState<Record<string, string[]>>({})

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
    saveSelectedSourceContext({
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
          <p className="eyebrow">Nguồn học tập · Verified RAG</p>
          <h1>Tài liệu của tôi</h1>
        </div>
        <a className="btn btn-secondary" href="/">Trang chủ</a>
      </header>

      <form className="card preview-stack" onSubmit={event => { void handleUpload(event) }}>
        <h2>Tải lên tài liệu học tập</h2>
        <p className="caption muted">
          Hỗ trợ {ALLOWED_SOURCE_EXTENSIONS.map(ext => `.${ext}`).join(', ')} (tối đa 25 MB). Sau khi trích xuất, bạn có thể tick chọn đúng chương/mục để tạo khóa học.
        </p>
        <label className="field">
          Chọn tệp tài liệu
          <input
            className="input"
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

      <div className="preview-chips" role="tablist" aria-label="Phân loại tài liệu">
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
      {loadError && <p className="card card-wrong" role="alert">{loadError}</p>}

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

        return (
          <article className="card preview-stack" key={source.id}>
            <div className="preview-row">
              <div className="preview-stack">
                <h3>{source.title}</h3>
                <span className="caption muted">{STATUS_LABELS[source.status]}</span>
              </div>
              <span className="pill">.{source.sourceType}</span>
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
                              className={'card preview-option' + (checked ? ' is-selected' : '')}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleSection(source.id, section.anchor)}
                              />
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

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-light btn-sm"
                    onClick={() => handleCreateCourseFromSource(source)}
                  >
                    Tạo khóa học từ tài liệu này
                    {chosen.length > 0 ? ` (${chosen.length} mục)` : ''}
                  </button>
                </div>
              </div>
            )}

            <div style={{ marginTop: '8px' }}>
              <button
                type="button"
                className="btn btn-light btn-sm"
                onClick={async () => {
                  await deleteSource(source.id)
                  setSources(prev => prev.filter(item => item.id !== source.id))
                }}
              >
                Xóa tài liệu
              </button>
            </div>
          </article>
        )
      })}
    </section>
  )
}
