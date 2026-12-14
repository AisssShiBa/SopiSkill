import katex from 'katex'

export function MathText({ text }: { text: string }) {
  return text.split(/(\$\$[^$]+\$\$|\$[^$]+\$)/g).map((part, index) => {
    if (!part.startsWith('$') || !part.endsWith('$')) return part
    const delimiter = part.startsWith('$$') ? 2 : 1
    const html = katex.renderToString(part.slice(delimiter, -delimiter), {
      displayMode: delimiter === 2,
      throwOnError: false,
    })
    return <span key={index} dangerouslySetInnerHTML={{ __html: html }} />
  })
}
