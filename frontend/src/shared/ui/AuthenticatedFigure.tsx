import { useEffect, useState } from 'react'
import { getAccessToken } from '../auth/tokenStore'

export type LessonFigureSpec = {
  sourceId: string
  figureId: string
  caption: string
}

/**
 * Tải hình minh họa qua /api/v1/library/figures/:sourceId/:figureId kèm Bearer token
 * để giữ kiểm soát quyền sở hữu phía server (không dựa vào URL công khai trần).
 */
export function AuthenticatedFigure({ figure }: { figure: LessonFigureSpec }) {
  const [state, setState] = useState<{
    src: string | null
    error: string | null
  }>({ src: null, error: null })

  useEffect(() => {
    let active = true
    let objectUrl: string | null = null
    const url = `/api/v1/library/figures/${encodeURIComponent(figure.sourceId)}/${encodeURIComponent(figure.figureId)}`
    const headers = new Headers()
    const token = getAccessToken()
    if (token) headers.set('Authorization', `Bearer ${token}`)

    fetch(url, { method: 'GET', headers, credentials: 'include' })
      .then(async response => {
        if (!response.ok) {
          throw new Error(`Không thể tải hình minh họa (HTTP ${response.status})`)
        }
        const blob = await response.blob()
        if (!active) return
        objectUrl = URL.createObjectURL(blob)
        setState({ src: objectUrl, error: null })
      })
      .catch(error => {
        if (!active) return
        setState({
          src: null,
          error: error instanceof Error ? error.message : 'Chưa tải được hình minh họa.',
        })
      })

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [figure.sourceId, figure.figureId])

  return (
    <figure className="card preview-stack lesson-figure-card">
      {state.src ? (
        <img
          src={state.src}
          alt={figure.caption}
          className="lesson-figure-img"
          loading="lazy"
        />
      ) : state.error ? (
        <p className="caption muted" role="alert">{state.error}</p>
      ) : (
        <p className="caption muted" role="status">Đang tải hình minh họa…</p>
      )}
      <figcaption className="caption muted">{figure.caption}</figcaption>
    </figure>
  )
}
