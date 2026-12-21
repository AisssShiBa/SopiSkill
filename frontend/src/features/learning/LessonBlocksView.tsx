import { useState } from 'react'
import type { LessonDetailDTO } from '@sopiskill/shared'
import { MathText } from '../../shared/ui/MathText'
import { Progress } from '../../shared/ui/primitives'

type LessonBlocks = NonNullable<LessonDetailDTO['blocks']>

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

function TakeawayAndTerms({ blocks }: { blocks: LessonBlocks }) {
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
    </div>
  )
}

export function LessonBlocksView({ blocks }: { blocks: LessonBlocks }) {
  const [step, setStep] = useState(0)
  const [showAll, setShowAll] = useState(false)

  const totalSteps = blocks.sections.length + 1
  const currentStep = Math.min(step, totalSteps - 1)
  const isSummaryStep = currentStep === blocks.sections.length
  const currentSection = !isSummaryStep ? blocks.sections[currentStep] : null
  const percent = Math.round(((currentStep + 1) / totalSteps) * 100)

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
            <TakeawayAndTerms blocks={blocks} />
          </div>
        ) : (
          <div className="preview-stack">
            {currentSection ? (
              <section className="preview-stack">
                <h2>{currentSection.heading}</h2>
                {renderParagraphs(currentSection.body)}
              </section>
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
                {currentStep === blocks.sections.length - 1 ? 'Xem ghi nhớ & thuật ngữ' : 'Bước tiếp theo'}
              </button>
            </nav>
          </div>
        )}
      </div>
    </section>
  )
}
