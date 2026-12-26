import { useId, useMemo } from 'react'

export type DiagramVisualSpec = {
  title: string
  content: string
  caption?: string
}

type ParsedNode = {
  id: string
  label: string
}

type ParsedEdge = {
  from: string
  to: string
  label?: string
}

const ARROW_SPLIT_RE = /\s*(?:--+>|=+>|->|→|⇒)\s*/
const MERMAID_EDGE_RE = /^(.+?)\s*(?:--+>|->|=>|→)\s*(?:\|([^|]+)\|\s*)?(.+)$/
const NODE_DEF_RE = /^([A-Za-z0-9_-]+)\s*[[({"]+([^\]})"]+)[\]})"]+$/

function parseNodeToken(raw: string): ParsedNode {
  const trimmed = raw.trim().replace(/;$/, '').trim()
  const match = NODE_DEF_RE.exec(trimmed)
  if (match) {
    return { id: match[1].trim(), label: match[2].trim() }
  }
  const cleanLabel = trimmed.replace(/^["']|["']$/g, '').trim()
  return { id: cleanLabel, label: cleanLabel }
}

function parseFlowDiagram(content: string): { nodes: ParsedNode[]; edges: ParsedEdge[] } | null {
  const lines = content
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line.length > 0 && !/^(flowchart|graph)\s+/i.test(line) && !line.startsWith('%%'))

  const nodeMap = new Map<string, ParsedNode>()
  const edges: ParsedEdge[] = []

  const registerNode = (node: ParsedNode) => {
    const existing = nodeMap.get(node.id)
    if (!existing) {
      nodeMap.set(node.id, node)
    } else if (existing.label === existing.id && node.label !== node.id) {
      nodeMap.set(node.id, node)
    }
  }

  for (const line of lines) {
    if (!/(?:--+>|->|=>|→|⇒)/.test(line)) continue

    // Support chained single-line flows: A -> B -> C -> D
    const chainParts = line.split(ARROW_SPLIT_RE).map(p => p.trim()).filter(Boolean)
    if (chainParts.length > 2 && !line.includes('|')) {
      const chainNodes = chainParts.map(parseNodeToken)
      for (let i = 0; i < chainNodes.length; i += 1) {
        registerNode(chainNodes[i])
        if (i > 0) {
          edges.push({ from: chainNodes[i - 1].id, to: chainNodes[i].id })
        }
      }
      continue
    }

    const match = MERMAID_EDGE_RE.exec(line)
    if (match) {
      const fromNode = parseNodeToken(match[1])
      const edgeLabel = match[2]?.trim()
      const toNode = parseNodeToken(match[3])
      if (fromNode.id && toNode.id) {
        registerNode(fromNode)
        registerNode(toNode)
        edges.push({ from: fromNode.id, to: toNode.id, ...(edgeLabel ? { label: edgeLabel } : {}) })
      }
    }
  }

  const nodes = Array.from(nodeMap.values())
  if (nodes.length < 2 || edges.length === 0 || nodes.length > 16) {
    return null
  }
  return { nodes, edges }
}

function truncateLabel(label: string, maxLen = 36): string {
  return label.length > maxLen ? `${label.slice(0, maxLen - 1)}…` : label
}

export function DiagramVisualSvg({ visual }: { visual: DiagramVisualSpec }) {
  const markerId = useId()
  const graph = useMemo(() => parseFlowDiagram(visual.content), [visual.content])

  if (!graph) {
    return (
      <figure className="preview-takeaway preview-stack tutor-diagram-card">
        <div className="preview-row">
          <strong>{visual.title}</strong>
          <span className="pill">Sơ đồ</span>
        </div>
        <pre className="course-copy">{visual.content}</pre>
        {visual.caption && <figcaption className="caption muted">{visual.caption}</figcaption>}
      </figure>
    )
  }

  const nodeW = 280
  const nodeH = 44
  const gapY = 36
  const padX = 36
  const padY = 20
  const svgW = nodeW + padX * 2
  const svgH = padY * 2 + graph.nodes.length * nodeH + (graph.nodes.length - 1) * gapY

  const positions = new Map<string, { x: number; y: number }>()
  graph.nodes.forEach((node, idx) => {
    positions.set(node.id, {
      x: padX,
      y: padY + idx * (nodeH + gapY),
    })
  })

  return (
    <figure className="card preview-stack tutor-diagram-card">
      <div className="preview-row">
        <strong>{visual.title}</strong>
        <span className="pill">Sơ đồ minh họa</span>
      </div>

      <svg
        className="tutor-diagram-svg"
        viewBox={`0 0 ${svgW} ${svgH}`}
        role="img"
        aria-label={`Sơ đồ minh họa ${visual.title}`}
      >
        <defs>
          <marker
            id={markerId}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="currentColor" />
          </marker>
        </defs>

        {graph.edges.map((edge, idx) => {
          const fromPos = positions.get(edge.from)
          const toPos = positions.get(edge.to)
          if (!fromPos || !toPos) return null

          const fromIdx = graph.nodes.findIndex(n => n.id === edge.from)
          const toIdx = graph.nodes.findIndex(n => n.id === edge.to)
          const centerX = padX + nodeW / 2

          // Adjacent downward edge: straight vertical arrow
          if (toIdx === fromIdx + 1) {
            const y1 = fromPos.y + nodeH
            const y2 = toPos.y - 3
            return (
              <g key={`edge-${idx}`}>
                <line
                  x1={centerX}
                  y1={y1}
                  x2={centerX}
                  y2={y2}
                  className="diagram-edge-line"
                  markerEnd={`url(#${markerId})`}
                />
                {edge.label && (
                  <text x={centerX + 8} y={(y1 + y2) / 2 + 4} className="diagram-edge-label">
                    {truncateLabel(edge.label, 24)}
                  </text>
                )}
              </g>
            )
          }

          // Non-adjacent or back-edge: smooth curved path on the right side
          const xStart = fromPos.x + nodeW
          const yStart = fromPos.y + nodeH / 2
          const xEnd = toPos.x + nodeW + 3
          const yEnd = toPos.y + nodeH / 2
          const curveX = Math.min(svgW - 8, xStart + 26)
          return (
            <g key={`edge-${idx}`}>
              <path
                d={`M ${xStart} ${yStart} C ${curveX} ${yStart}, ${curveX} ${yEnd}, ${xEnd} ${yEnd}`}
                className="diagram-edge-line"
                markerEnd={`url(#${markerId})`}
              />
              {edge.label && (
                <text x={curveX - 4} y={(yStart + yEnd) / 2} textAnchor="end" className="diagram-edge-label">
                  {truncateLabel(edge.label, 20)}
                </text>
              )}
            </g>
          )
        })}

        {graph.nodes.map(node => {
          const pos = positions.get(node.id)
          if (!pos) return null
          return (
            <g key={node.id}>
              <rect
                x={pos.x}
                y={pos.y}
                width={nodeW}
                height={nodeH}
                rx={12}
                className="diagram-node-box"
              />
              <text
                x={pos.x + nodeW / 2}
                y={pos.y + nodeH / 2 + 4}
                textAnchor="middle"
                className="diagram-node-text"
              >
                {truncateLabel(node.label)}
              </text>
            </g>
          )
        })}
      </svg>

      {visual.caption && <figcaption className="caption muted">{visual.caption}</figcaption>}
    </figure>
  )
}
