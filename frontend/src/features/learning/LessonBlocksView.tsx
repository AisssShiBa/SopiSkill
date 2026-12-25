import { useState } from 'react'
import type { LessonDetailDTO } from '@sopiskill/shared'
import { AuthenticatedFigure, type LessonFigureSpec } from '../../shared/ui/AuthenticatedFigure'
import { FunctionPlotSvg, type FunctionPlotSpec } from '../../shared/ui/FunctionPlotSvg'
import { MathText } from '../../shared/ui/MathText'
import { Progress } from '../../shared/ui/primitives'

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

function renderParagraphs(body: string) {
  const paragraphs = body
    .split(/\n{2,}/)
    .map(part => part.trim())
    .filter(Boolean)

  if (paragraphs.length === 0) {
    return <p className="course-copy"><MathText text={body} /></p>
  }

  return paragraphs.map((paragraph, index) => (
    <p key={index} className="course-copy">
      <MathText text={paragraph} />
    </p>
  ))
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
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => { void handleCopy() }}>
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
          <h3>Ví dụ mã nguồn ({codeExamples.length})</h3>
          {codeExamples.map((example, index) => (
            <CodeExampleCard key={`${example.title}-${index}`} example={example} />
          ))}
        </section>
      )}
      {plots.length > 0 && (
        <section className="preview-stack" aria-label="Đồ thị minh họa">
          <h3>Đồ thị tương tác ({plots.length})</h3>
          {plots.map((plot, index) => (
            <FunctionPlotSvg key={`${plot.title}-${index}`} plot={plot} />
          ))}
        </section>
      )}
      {figures.length > 0 && (
        <section className="preview-stack" aria-label="Hình minh họa từ tài liệu">
          <h3>Hình minh họa từ tài liệu ({figures.length})</h3>
          {figures.map((figure, index) => (
            <AuthenticatedFigure key={`${figure.sourceId}-${figure.figureId}-${index}`} figure={figure} />
          ))}
        </section>
      )}
    </div>
  )
}

function TakeawayAndTerms({ blocks }: { blocks: ExtendedLessonBlocks }) {
  const citations = blocks.citations ?? []
  return (
    <div className="preview-stack">
      <section className="preview-takeaway" aria-label="Ghi nhớ nhanh">
        <strong>Ghi nhớ nhanh. </strong>
        <MathText text={blocks.takeaway} />
      </section>

      {blocks.terms.length > 0 && (
        <section className="preview-stack" aria-label="Thuật ngữ trọng tâm">
          <h3>Thuật ngữ trọng tâm ({blocks.terms.length})</h3>
          <dl className="preview-list lesson-terms-list">
            {blocks.terms.map((item, index) => (
              <div className="card preview-stack" key={`${item.term}-${index}`}>
                <dt><strong>{item.term}</strong></dt>
                <dd className="muted"><MathText text={item.definition} /></dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {citations.length > 0 && (
        <section className="preview-stack" aria-label="Nguồn trích dẫn xác thực">
          <h3>Nguồn trích dẫn xác thực ({citations.length})</h3>
          <ul className="preview-list">
            {citations.map((citation, index) => (
              <li className="card preview-stack" key={`${citation.sourceTitle}-${index}`}>
                <div className="preview-row">
                  <strong>
                    {citation.sourceTitle}
                    {citation.pageNumber != null ? ` · trang ${citation.pageNumber}` : ''}
                  </strong>
                  {citation.verified !== false && (
                    <span className="badge badge-success">Đã xác thực</span>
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

export function LessonBlocksView({ blocks }: { blocks: ExtendedLessonBlocks }) {
  const [step, setStep] = useState(0)
  const [showAll, setShowAll] = useState(false)

  const hasInteractiveMedia =
    (blocks.codeExamples?.length ?? 0) > 0 ||
    (blocks.plots?.length ?? 0) > 0 ||
    (blocks.figures?.length ?? 0) > 0
  const mediaStepIndex = hasInteractiveMedia ? blocks.sections.length : -1
  const summaryStepIndex = blocks.sections.length + (hasInteractiveMedia ? 1 : 0)
  const totalSteps = summaryStepIndex + 1

  const currentStep = Math.min(step, totalSteps - 1)
  const isMediaStep = hasInteractiveMedia && currentStep === mediaStepIndex
  const isSummaryStep = currentStep === summaryStepIndex
  const currentSection = !isMediaStep && !isSummaryStep ? blocks.sections[currentStep] : null
  const percent = Math.round(((currentStep + 1) / totalSteps) * 100)

  const nextLabel =
    currentStep === summaryStepIndex - 1
      ? 'Xem ghi nhớ & thuật ngữ'
      : hasInteractiveMedia && currentStep === mediaStepIndex - 1
        ? 'Xem mã nguồn & đồ thị'
        : 'Bước tiếp theo'

  return (
    <section className="preview-stack" aria-label="Nội dung bài học theo từng bước">
      <div className="card preview-stack">
        <div className="preview-row">
          <span className="eyebrow">
            {showAll
              ? `${blocks.sections.length} phần · Ghi nhớ & thuật ngữ`
              : `Bước ${currentStep + 1}/${totalSteps}`}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowAll(prev => !prev)}
          >
            {showAll ? 'Xem từng bước' : 'Xem toàn bộ'}
          </button>
        </div>
        {!showAll && <Progress value={percent} label="Tiến độ đọc bài học" />}

        {showAll ? (
          <div className="preview-stack">
            {blocks.sections.map((section, index) => (
              <section className="preview-stack" key={`${section.heading}-${index}`}>
                <h2>{section.heading}</h2>
                {renderParagraphs(section.body)}
              </section>
            ))}
            {hasInteractiveMedia && <InteractiveMediaSection blocks={blocks} />}
            <TakeawayAndTerms blocks={blocks} />
          </div>
        ) : (
          <div className="preview-stack">
            {currentSection ? (
              <section className="preview-stack">
                <h2>{currentSection.heading}</h2>
                {renderParagraphs(currentSection.body)}
              </section>
            ) : isMediaStep ? (
              <InteractiveMediaSection blocks={blocks} />
            ) : (
              <TakeawayAndTerms blocks={blocks} />
            )}

            <nav className="preview-row" aria-label="Điều hướng bước học">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={currentStep === 0}
                onClick={() => setStep(prev => Math.max(0, prev - 1))}
              >
                Bước trước
              </button>
              <button
                type="button"
                className="btn btn-light"
                disabled={currentStep >= totalSteps - 1}
                onClick={() => setStep(prev => Math.min(totalSteps - 1, prev + 1))}
              >
                {nextLabel}
              </button>
            </nav>
          </div>
        )}
      </div>
    </section>
  )
}
