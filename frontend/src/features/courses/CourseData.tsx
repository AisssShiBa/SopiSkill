import { useEffect, useState, type ReactNode } from 'react'
import { ApiError } from '../../shared/api/client'

type Result<T> = { data: T } | { error: unknown }

export function CourseData<K extends string | number, T>({ id, load, missing, children }: {
  id: K
  load: (id: K) => Promise<T>
  missing?: string
  children: (data: T) => ReactNode
}) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ id: K; attempt: number; value: Result<T> }>()
  useEffect(() => {
    let active = true
    const finish = (value: Result<T>) => {
      if (active) setResult({ id, attempt, value })
    }
    load(id).then(data => finish({ data }), error => finish({ error }))
    return () => { active = false }
  }, [id, load, attempt])

  if (result?.id !== id || result.attempt !== attempt) return <p role="status">Đang tải…</p>
  if ('data' in result.value) return children(result.value.data)
  const { error } = result.value
  if (missing && error instanceof ApiError && [400, 404].includes(error.status)) {
    return <section className="card preview-stack"><h2>{missing}</h2><div><a className="btn btn-light btn-sm" href="/">Về trang chủ</a></div></section>
  }
  return <div className="card preview-stack"><p role="alert">Không tải được dữ liệu. Vui lòng thử lại.</p>
    <div><button type="button" className="btn btn-secondary" onClick={() => setAttempt(attempt + 1)}>Thử lại</button></div></div>
}
