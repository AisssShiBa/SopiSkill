import { lazy, Suspense } from 'react'

// Giữ nguyên công thức dạng văn bản khi tải chậm hoặc học ngoại tuyến.
const Formula = lazy(() => import('katex').then(({ default: katex }) => ({
  default: ({ source }: { source: string }) => {
    const delimiter = source.startsWith('$$') ? 2 : 1
    const html = katex.renderToString(source.slice(delimiter, -delimiter), {
      displayMode: delimiter === 2,
      throwOnError: false,
    })
    return <span dangerouslySetInnerHTML={{ __html: html }} />
  },
})).catch(() => ({ default: ({ source }: { source: string }) => <span>{source}</span> })))

export function MathText({ text }: { text: string }) {
  return text.split(/(\$\$[^$]+\$\$|\$[^$]+\$)/g).map((part, index) =>
    index % 2 === 0 ? part : (
      <Suspense key={index} fallback={part}><Formula source={part} /></Suspense>
    ),
  )
}
