import demo from '../../handoff/demo.json'
import { DemoNote } from '../../shared/ui/primitives'

export function Sources() {
  return <section className="preview-form-page preview-stack"><header className="preview-row"><div><p className="eyebrow">Nguồn học tập</p><h1>Tài liệu của tôi</h1></div><a className="btn btn-secondary" href="/">Trang chủ</a></header>
    <article className="card preview-stack"><h2>Tải lên PDF</h2><p className="muted">Bản xem thử sử dụng tài liệu mẫu để minh họa thư viện nguồn.</p><a className="btn btn-light" href="/new/source">Tạo khóa học từ tài liệu</a></article>
    <h2>Tài liệu của bạn ({demo.sources.total})</h2>
    {demo.sources.items.map(source => <article className="card preview-stack" key={source.id}><div className="preview-row"><h3>{source.title}</h3><span className="pill">{source.sourceType}</span></div><p className="muted">{source.author}</p><p>{source.brief?.what}</p>{source.canonicalUrl && <a href={source.canonicalUrl} target="_blank" rel="noreferrer">Xem nguồn</a>}</article>)}
    <DemoNote />
  </section>
}
