import { useMemo, useState } from 'react'
import { sampleFunctionPoints } from './mathExpression'

export type FunctionPlotParam = {
  name: string
  min: number
  max: number
  step?: number
  defaultValue: number
}

export type FunctionPlotSpec = {
  title: string
  caption?: string
  expression: string
  xRange: [number, number]
  params?: FunctionPlotParam[]
}

const WIDTH = 560
const HEIGHT = 260
const PAD = 32

export function FunctionPlotSvg({ plot }: { plot: FunctionPlotSpec }) {
  const [paramValues, setParamValues] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {}
    for (const param of plot.params ?? []) {
      initial[param.name] = param.defaultValue
    }
    return initial
  })

  const sampled = useMemo(
    () => sampleFunctionPoints(plot.expression, plot.xRange, paramValues),
    [plot.expression, plot.xRange, paramValues],
  )

  const [xMin, xMax] = plot.xRange
  const { yMin, yMax } = sampled

  const mapX = (x: number) => PAD + ((x - xMin) / (xMax - xMin)) * (WIDTH - PAD * 2)
  const mapY = (y: number) => HEIGHT - PAD - ((y - yMin) / (yMax - yMin)) * (HEIGHT - PAD * 2)

  const xAxisY = yMin <= 0 && yMax >= 0 ? mapY(0) : HEIGHT - PAD
  const yAxisX = xMin <= 0 && xMax >= 0 ? mapX(0) : PAD

  return (
    <figure className="card preview-stack function-plot-card">
      <div className="preview-row">
        <div>
          <strong>{plot.title}</strong>
          <p className="caption muted">f(x) = {plot.expression}</p>
        </div>
        <span className="pill">Đồ thị tương tác</span>
      </div>

      {sampled.error ? (
        <p className="card card-wrong" role="alert">{sampled.error}</p>
      ) : (
        <svg
          className="function-plot-svg"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={`Đồ thị hàm số ${plot.title}: f(x) = ${plot.expression}`}
        >
          <rect x={PAD} y={PAD} width={WIDTH - PAD * 2} height={HEIGHT - PAD * 2} className="plot-frame" />
          <line x1={PAD} y1={xAxisY} x2={WIDTH - PAD} y2={xAxisY} className="plot-axis" />
          <line x1={yAxisX} y1={PAD} x2={yAxisX} y2={HEIGHT - PAD} className="plot-axis" />

          {sampled.segments.map((segment, index) => (
            <polyline
              key={index}
              fill="none"
              className="plot-curve"
              points={segment.map(point => `${mapX(point.x).toFixed(2)},${mapY(point.y).toFixed(2)}`).join(' ')}
            />
          ))}

          <text x={PAD} y={HEIGHT - 8} className="plot-tick">{xMin}</text>
          <text x={WIDTH - PAD} y={HEIGHT - 8} textAnchor="end" className="plot-tick">{xMax}</text>
          <text x={6} y={PAD + 6} className="plot-tick">{yMax.toFixed(1)}</text>
          <text x={6} y={HEIGHT - PAD} className="plot-tick">{yMin.toFixed(1)}</text>
        </svg>
      )}

      {plot.params && plot.params.length > 0 && (
        <div className="preview-stack">
          {plot.params.map(param => {
            const value = paramValues[param.name] ?? param.defaultValue
            return (
              <label key={param.name} className="field plot-slider-field">
                <span>Tham số {param.name} = <strong>{value}</strong></span>
                <input
                  type="range"
                  min={param.min}
                  max={param.max}
                  step={param.step ?? 0.5}
                  value={value}
                  aria-label={`Tham số ${param.name}`}
                  onChange={event => {
                    const next = Number(event.target.value)
                    setParamValues(prev => ({ ...prev, [param.name]: next }))
                  }}
                />
              </label>
            )
          })}
        </div>
      )}

      {plot.caption && <figcaption className="caption muted">{plot.caption}</figcaption>}
    </figure>
  )
}
