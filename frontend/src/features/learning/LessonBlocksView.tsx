import { useState } from 'react'
import type { LessonDetailDTO } from '@sopiskill/shared'
import Icon from '../../handoff/Icon'
import { AuthenticatedFigure, type LessonFigureSpec } from '../../shared/ui/AuthenticatedFigure'
import { FunctionPlotSvg, type FunctionPlotSpec } from '../../shared/ui/FunctionPlotSvg'
import { MathText } from '../../shared/ui/MathText'

export type CodeExampleBlock = {
  title: string
  language: string
  code: string
  caption?: string
}

export type LessonCitationBlock = {
  sourceTitle: string
  pageNumber?: number | null
  quote: string
  verified?: boolean
}

export type ExtendedLessonBlocks = NonNullable<LessonDetailDTO['blocks']> & {
  codeExamples?: CodeExampleBlock[]
  plots?: FunctionPlotSpec[]
  figures?: LessonFigureSpec[]
  citations?: LessonCitationBlock[]
}

function renderInlineRichText(text: string) {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return tokens.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx}>
          <MathText text={part.slice(2, -2)} />
        </strong>
      )
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={idx} className="inline-code">
          {part.slice(1, -1)}
        </code>
      )
    }
    return <MathText key={idx} text={part} />
  })
}

function renderRichBody(body: string) {
  const chunks = body
    .split(/\n{2,}/)
    .map(part => part.trim())
    .filter(Boolean)

  if (chunks.length === 0) {
    return <p className="lesson-editorial-copy">{renderInlineRichText(body)}</p>
  }

  return chunks.map((chunk, index) => {
    const lines = chunk.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    const isBulletList = lines.length > 1 && lines.every(line => /^[-*•]\s+/.test(line))
    if (isBulletList) {
      return (
        <ul key={index} className="lesson-bullet-list">
          {lines.map((line, lIdx) => (
            <li key={lIdx}>{renderInlineRichText(line.replace(/^[-*•]\s+/, ''))}</li>
          ))}
        </ul>
      )
    }
    return (
      <p key={index} className="lesson-editorial-copy">
        {renderInlineRichText(chunk)}
      </p>
    )
  })
}

function CodeExampleCard({ example }: { example: CodeExampleBlock }) {
  const [copied, setCopied] = useState(false)

  async function handleCopy() {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return
    try {
      await navigator.clipboard.writeText(example.code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Ignore clipboard permission failures.
    }
  }

  return (
    <section className="card preview-stack">
      <div className="preview-row">
        <div className="preview-chips">
          <strong>{example.title}</strong>
          <span className="pill">{example.language}</span>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => { void handleCopy() }}
        >
          {copied ? 'Đã sao chép' : 'Sao chép'}
        </button>
      </div>
      <pre className="code-block">
        <code>{example.code}</code>
      </pre>
      {example.caption && <p className="caption muted">{example.caption}</p>}
    </section>
  )
}

function InteractiveMediaSection({ blocks }: { blocks: ExtendedLessonBlocks }) {
  const codeExamples = blocks.codeExamples ?? []
  const plots = blocks.plots ?? []
  const figures = blocks.figures ?? []

  return (
    <div className="preview-stack">
      {codeExamples.length > 0 && (
        <section className="preview-stack" aria-label="Ví dụ mã nguồn">
          <p className="eyebrow">Thực hành &amp; Mã nguồn</p>
          {codeExamples.map((example, index) => (
            <CodeExampleCard key={`${example.title}-${index}`} example={example} />
          ))}
        </section>
      )}
      {plots.length > 0 && (
        <section className="preview-stack" aria-label="Đồ thị minh họa">
          <p className="eyebrow">Đồ thị tương tác</p>
          {plots.map((plot, index) => (
            <FunctionPlotSvg key={`${plot.title}-${index}`} plot={plot} />
          ))}
        </section>
      )}
      {figures.length > 0 && (
        <section className="preview-stack" aria-label="Hình minh họa từ tài liệu">
          <p className="eyebrow">Hình minh họa từ tài liệu</p>
          {figures.map((figure, index) => (
            <AuthenticatedFigure key={`${figure.sourceId}-${figure.figureId}-${index}`} figure={figure} />
          ))}
        </section>
      )}
    </div>
  )
}

export function TakeawayAndTerms({ blocks }: { blocks: ExtendedLessonBlocks }) {
  const citations = blocks.citations ?? []
  const [selectedTerm, setSelectedTerm] = useState<string | null>(blocks.terms[0]?.term ?? null)
  const activeTermObj = blocks.terms.find(item => item.term === selectedTerm) ?? blocks.terms[0]

  return (
    <div className="preview-stack">
      <section className="preview-takeaway" aria-label="Ghi nhớ nhanh">
        <strong>Ghi nhớ nhanh: </strong>
        {renderInlineRichText(blocks.takeaway)}
      </section>

      {blocks.terms.length > 0 && (
        <section className="preview-stack" aria-label="Thuật ngữ trọng tâm" style={{ gap: 'var(--space-md)' }}>
          <div className="preview-chips" role="group" aria-label="Chọn thuật ngữ để xem định nghĩa">
            {blocks.terms.map((item, index) => {
              const active = activeTermObj?.term === item.term
              return (
                <button
                  key={`${item.term}-${index}`}
                  type="button"
                  aria-pressed={active}
                  className={'tutor-chip' + (active ? ' is-active-term' : '')}
                  onClick={() => setSelectedTerm(item.term)}
                >
                  {item.term}
                </button>
              )
            })}
          </div>
          {activeTermObj && (
            <div className="card preview-stack" style={{ gap: 'var(--space-xs)' }}>
              <strong>{activeTermObj.term}</strong>
              <p className="muted">{renderInlineRichText(activeTermObj.definition)}</p>
            </div>
          )}
        </section>
      )}

      {citations.length > 0 && (
        <section className="card lesson-citations preview-stack" aria-label="Nguồn của bài học">
          <h3 className="lesson-citations-title">Nguồn của bài học</h3>
          <ul className="preview-list">
            {citations.map((citation, index) => (
              <li className="preview-stack" key={`${citation.sourceTitle}-${index}`} style={{ gap: 'var(--space-xs)' }}>
                <div className="preview-row">
                  <strong>
                    {citation.sourceTitle}
                    {citation.pageNumber != null ? ` · trang ${citation.pageNumber}` : ''}
                  </strong>
                  {citation.verified === true && (
                    <span className="badge badge-success">
                      <Icon name="check" size={13} /> Đã xác thực
                    </span>
                  )}
                </div>
                <blockquote className="lesson-citation-quote">{citation.quote}</blockquote>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

export function RichLessonBody({ body }: { body: string }) {
  return <>{renderRichBody(body)}</>
}

function getLessonTheoryStepCount(blocks: ExtendedLessonBlocks): number {
  const hasInteractiveMedia =
    (blocks.codeExamples?.length ?? 0) > 0 ||
    (blocks.plots?.length ?? 0) > 0 ||
    (blocks.figures?.length ?? 0) > 0
  return blocks.sections.length + (hasInteractiveMedia ? 1 : 0)
}

export function LessonBlocksView({
  blocks,
  step,
  showAll,
  lessonTitle,
  lessonPosition,
}: {
  blocks: ExtendedLessonBlocks
  step: number
  showAll: boolean
  lessonTitle: string
  lessonPosition: number
}) {
  const hasInteractiveMedia =
    (blocks.codeExamples?.length ?? 0) > 0 ||
    (blocks.plots?.length ?? 0) > 0 ||
    (blocks.figures?.length ?? 0) > 0
  const totalSteps = getLessonTheoryStepCount(blocks)
  const safeStep = Math.max(0, Math.min(step, totalSteps - 1))
  const isMediaStep = hasInteractiveMedia && safeStep === blocks.sections.length
  const isLastStep = safeStep === totalSteps - 1
  const currentSection = !isMediaStep ? blocks.sections[safeStep] : null
  const firstCitation = blocks.citations?.[0]

  if (showAll) {
    return (
      <div className="lesson-editorial preview-stack">
        <header className="preview-stack" style={{ gap: 'var(--space-xs)' }}>
          <p className="eyebrow">Bài {lessonPosition} · Toàn bộ lý thuyết</p>
          <h1 className="lesson-editorial-title">{lessonTitle}</h1>
          {firstCitation && (
            <span className="pill preview-citation">
              {firstCitation.sourceTitle}
              {firstCitation.pageNumber != null ? ` · tr. ${firstCitation.pageNumber}` : ''}
            </span>
          )}
        </header>
        {blocks.sections.map((section, index) => (
          <section className="lesson-section-block preview-stack" key={`${section.heading}-${index}`}>
            <h2>{section.heading}</h2>
            {renderRichBody(section.body)}
          </section>
        ))}
        {hasInteractiveMedia && <InteractiveMediaSection blocks={blocks} />}
        <TakeawayAndTerms blocks={blocks} />
      </div>
    )
  }

  return (
    <div className="lesson-editorial preview-stack">
      {currentSection ? (
        <section className="lesson-section-block preview-stack">
          <p className="eyebrow">
            Bài {lessonPosition} · Phần {safeStep + 1}/{blocks.sections.length}
          </p>
          <h1 className="lesson-editorial-title">{currentSection.heading}</h1>
          {safeStep === 0 && firstCitation && (
            <span className="pill preview-citation">
              {firstCitation.sourceTitle}
              {firstCitation.pageNumber != null ? ` · tr. ${firstCitation.pageNumber}` : ''}
            </span>
          )}
          {renderRichBody(currentSection.body)}
        </section>
      ) : (
        <section className="lesson-section-block preview-stack">
          <p className="eyebrow">Bài {lessonPosition} · Ví dụ &amp; Minh họa</p>
          <h1 className="lesson-editorial-title">{lessonTitle}</h1>
          <InteractiveMediaSection blocks={blocks} />
        </section>
      )}

      {isLastStep && <TakeawayAndTerms blocks={blocks} />}

      <p className="caption muted lesson-footnote">{lessonTitle}</p>
    </div>
  )
}
