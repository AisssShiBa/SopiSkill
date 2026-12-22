type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '^' }
  | { type: 'lparen' }
  | { type: 'rparen' }

const MATH_FUNCTIONS: Record<string, (value: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  sqrt: Math.sqrt,
  abs: Math.abs,
  log: Math.log10,
  ln: Math.log,
  exp: Math.exp,
}

const MATH_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
}

function tokenize(expression: string): Token[] {
  const tokens: Token[] = []
  let index = 0

  while (index < expression.length) {
    const ch = expression[index]
    if (/\s/.test(ch)) {
      index += 1
      continue
    }
    if (/[0-9.]/.test(ch)) {
      let end = index
      let dotCount = 0
      while (end < expression.length && /[0-9.]/.test(expression[end])) {
        if (expression[end] === '.') dotCount += 1
        end += 1
      }
      if (dotCount > 1) throw new Error('Số thập phân không hợp lệ')
      const num = Number(expression.slice(index, end))
      if (!Number.isFinite(num)) throw new Error('Giá trị số không hợp lệ')
      tokens.push({ type: 'number', value: num })
      index = end
      continue
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let end = index
      while (end < expression.length && /[a-zA-Z0-9_]/.test(expression[end])) {
        end += 1
      }
      tokens.push({ type: 'ident', value: expression.slice(index, end) })
      index = end
      continue
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      tokens.push({ type: 'op', value: ch })
      index += 1
      continue
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' })
      index += 1
      continue
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' })
      index += 1
      continue
    }
    throw new Error(`Ký tự không được phép trong biểu thức toán học: ${ch}`)
  }

  if (tokens.length === 0) throw new Error('Biểu thức rỗng')
  return tokens
}

/**
 * Đánh giá biểu thức toán học an toàn (zero-eval, recursive-descent parser).
 * Không dùng eval() hay new Function().
 */
export function evaluateMathExpression(
  expression: string,
  variables: Record<string, number>,
): number {
  const tokens = tokenize(expression)
  let pos = 0

  function peek(): Token | undefined {
    return tokens[pos]
  }

  function consume(): Token {
    const token = tokens[pos]
    if (!token) throw new Error('Biểu thức kết thúc sớm')
    pos += 1
    return token
  }

  function parseExpr(): number {
    let left = parseTerm()
    while (true) {
      const next = peek()
      if (next?.type === 'op' && (next.value === '+' || next.value === '-')) {
        consume()
        const right = parseTerm()
        left = next.value === '+' ? left + right : left - right
      } else {
        break
      }
    }
    return left
  }

  function parseTerm(): number {
    let left = parsePower()
    while (true) {
      const next = peek()
      if (next?.type === 'op' && (next.value === '*' || next.value === '/')) {
        consume()
        const right = parsePower()
        left = next.value === '*' ? left * right : left / right
      } else if (next?.type === 'ident' || next?.type === 'lparen') {
        // Hỗ trợ phép nhân ngầm: 2x, 2(x+1), a(x)
        const right = parsePower()
        left *= right
      } else {
        break
      }
    }
    return left
  }

  function parsePower(): number {
    const base = parseUnary()
    const next = peek()
    if (next?.type === 'op' && next.value === '^') {
      consume()
      const exponent = parsePower()
      return Math.pow(base, exponent)
    }
    return base
  }

  function parseUnary(): number {
    const next = peek()
    if (next?.type === 'op' && (next.value === '+' || next.value === '-')) {
      consume()
      const value = parseUnary()
      return next.value === '-' ? -value : value
    }
    return parsePrimary()
  }

  function parsePrimary(): number {
    const token = consume()
    if (token.type === 'number') return token.value
    if (token.type === 'lparen') {
      const value = parseExpr()
      const closing = peek()
      if (closing?.type !== 'rparen') throw new Error('Thiếu dấu ngoặc đóng')
      consume()
      return value
    }
    if (token.type === 'ident') {
      const lower = token.value.toLowerCase()
      if (peek()?.type === 'lparen') {
        const fn = MATH_FUNCTIONS[lower]
        if (!fn) throw new Error(`Hàm không được hỗ trợ: ${token.value}`)
        consume()
        const arg = parseExpr()
        const closing = peek()
        if (closing?.type !== 'rparen') throw new Error('Thiếu dấu ngoặc đóng cho hàm')
        consume()
        return fn(arg)
      }
      if (Object.prototype.hasOwnProperty.call(variables, token.value)) {
        return variables[token.value]
      }
      if (Object.prototype.hasOwnProperty.call(MATH_CONSTANTS, lower)) {
        return MATH_CONSTANTS[lower]
      }
      throw new Error(`Biến chưa được định nghĩa: ${token.value}`)
    }
    throw new Error('Cú pháp biểu thức không hợp lệ')
  }

  const result = parseExpr()
  if (pos < tokens.length) {
    throw new Error('Dư toán hạng trong biểu thức')
  }
  return result
}

export type SampledPlot = {
  segments: Array<Array<{ x: number; y: number }>>
  yMin: number
  yMax: number
  error: string | null
}

export function sampleFunctionPoints(
  expression: string,
  xRange: readonly [number, number],
  params: Record<string, number>,
  samples = 120,
): SampledPlot {
  const [xMin, xMax] = xRange
  if (!Number.isFinite(xMin) || !Number.isFinite(xMax) || xMax <= xMin) {
    return { segments: [], yMin: -1, yMax: 1, error: 'Khoảng x không hợp lệ' }
  }

  const segments: Array<Array<{ x: number; y: number }>> = []
  let current: Array<{ x: number; y: number }> = []
  let yMin = Infinity
  let yMax = -Infinity

  for (let i = 0; i <= samples; i += 1) {
    const x = xMin + ((xMax - xMin) * i) / samples
    let y: number
    try {
      y = evaluateMathExpression(expression, { ...params, x })
    } catch (error) {
      return {
        segments: [],
        yMin: -1,
        yMax: 1,
        error: error instanceof Error ? error.message : 'Không thể phân tích biểu thức',
      }
    }

    if (Number.isFinite(y) && Math.abs(y) <= 1e6) {
      current.push({ x, y })
      if (y < yMin) yMin = y
      if (y > yMax) yMax = y
    } else if (current.length > 0) {
      segments.push(current)
      current = []
    }
  }
  if (current.length > 0) segments.push(current)

  if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
    return { segments: [], yMin: -1, yMax: 1, error: 'Hàm không xác định trên khoảng đã chọn' }
  }
  if (Math.abs(yMax - yMin) < 1e-6) {
    yMin -= 1
    yMax += 1
  } else {
    const pad = (yMax - yMin) * 0.1
    yMin -= pad
    yMax += pad
  }

  return { segments, yMin, yMax, error: null }
}
