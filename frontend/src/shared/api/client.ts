// Dùng chung cho các luồng; xin Đạt review.
import * as z from 'zod'
import {
  authCredentialsSchema,
  authLoginResponseSchema,
  authMeResponseSchema,
  authRefreshResponseSchema,
  authRegisterResponseSchema,
  errorResponseSchema,
  type AuthCredentials,
  type AuthLoginResponse,
  type AuthRefreshResponse,
  type AuthRegisterResponse,
  type UserPublicDTO,
} from '@sopiskill/shared'
import { clearAccessToken, getAccessToken, setAccessToken } from '../auth/tokenStore'
import { navigateTo } from '../navigation'

const API_BASE = '/api/v1'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly requestId: string
  readonly details: unknown

  constructor(
    status: number,
    code: string,
    requestId: string,
    message: string,
    details: unknown = null,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.requestId = requestId
    this.details = details
  }
}

type RequestOptions = {
  method?: 'PUT' | 'GET' | 'POST' | 'PATCH' | 'DELETE'
  auth?: boolean
  csrf?: boolean
  rawBody?: Blob
  body?: unknown
  idempotencyKey?: string
  headers?: Record<string, string>
  retryOnUnauthorized?: boolean
}

type ResponseParser<T> = {
  parse(value: unknown): T
}

type ValidationDetail = {
  field: 'email' | 'password'
  message: string
}

let refreshPromise: Promise<AuthRefreshResponse['data']> | null = null

export function csrfToken() {
  const cookie = typeof document === 'undefined' ? '' : document.cookie
  const match = cookie.split(';').map(part => part.trim()).find(part => part.startsWith('csrf_token='))
  return match ? decodeURIComponent(match.slice('csrf_token='.length)) : ''
}

function genericMessage(status: number) {
  if (status >= 500) return 'Hệ thống đang gặp sự cố. Vui lòng thử lại sau.'
  return 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng và thử lại.'
}

async function parseError(response: Response): Promise<ApiError> {
  try {
    const parsed = errorResponseSchema.parse(await response.json())
    const { code, message, details, requestId } = parsed.error
    return new ApiError(response.status, code, requestId, message, details)
  } catch {
    return new ApiError(response.status, 'REQUEST_FAILED', '', genericMessage(response.status))
  }
}

export async function request<T>(
  path: string,
  schema: ResponseParser<T>,
  options: RequestOptions = {},
): Promise<T> {
  const headers = new Headers(options.headers)
  const token = options.auth ? getAccessToken() : null
  if (options.body !== undefined) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (options.idempotencyKey) headers.set('Idempotency-Key', options.idempotencyKey)
  if (options.csrf) {
    const token = csrfToken()
    if (token) headers.set('X-CSRF-Token', token)
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method: options.method ?? (options.body === undefined ? 'GET' : 'POST'),
    headers,
    credentials: 'include',
    body: options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
  })

  if (response.status === 204) return undefined as T
  if (!response.ok) {
    const error = await parseError(response)
    if (
      options.auth &&
      options.retryOnUnauthorized !== false &&
      response.status === 401 &&
      error.code === 'UNAUTHORIZED'
    ) {
      if (getAccessToken() === token) await refreshSession()
      return request(path, schema, { ...options, retryOnUnauthorized: false })
    }
    throw error
  }

  return schema.parse(await response.json())
}

function validateCredentials(credentials: AuthCredentials): AuthCredentials {
  const parsed = authCredentialsSchema.safeParse(credentials)
  if (parsed.success) return parsed.data

  const details: ValidationDetail[] = parsed.error.issues.map(issue => {
    const field = issue.path[0] === 'email' ? 'email' : 'password'
    const message = field === 'email'
      ? 'Email không hợp lệ'
      : issue.code === 'too_small'
        ? 'Mật khẩu cần ít nhất 8 ký tự'
        : issue.message
    return { field, message }
  })
  const message = details.map(detail => detail.message).join('. ')
  throw new ApiError(400, 'INVALID_INPUT', '', message, details)
}

export async function login(credentials: AuthCredentials): Promise<AuthLoginResponse['data']> {
  const parsed = validateCredentials(credentials)
  const response = await request('/auth/login', authLoginResponseSchema, { body: parsed })
  setAccessToken(response.data.accessToken, response.data.expiresIn)
  return response.data
}

export async function register(credentials: AuthCredentials): Promise<AuthRegisterResponse['data']> {
  const parsed = validateCredentials(credentials)
  const response = await request('/auth/register', authRegisterResponseSchema, { body: parsed })
  return response.data
}

export async function refreshSession(): Promise<AuthRefreshResponse['data']> {
  if (refreshPromise) return refreshPromise

  refreshPromise = (async () => {
    try {
      const response = await request('/auth/refresh', authRefreshResponseSchema, { method: 'POST', csrf: true })
      setAccessToken(response.data.accessToken, response.data.expiresIn)
      return response.data
    } catch (error) {
      clearAccessToken()
      if (typeof window !== 'undefined') navigateTo('/login')
      throw error
    } finally {
      refreshPromise = null
    }
  })()

  return refreshPromise
}

export async function getMe(): Promise<ReturnType<typeof authMeResponseSchema.parse>['data']> {
  const response = await request('/auth/me', authMeResponseSchema, { auth: true })
  return response.data
}

const updateMeRequestSchema = z.strictObject({
  displayName: z.string().trim().min(1, 'Tên hiển thị không được để trống').max(80, 'Tên hiển thị tối đa 80 ký tự'),
})

export async function updateMe(input: { displayName: string }): Promise<UserPublicDTO> {
  const parsed = updateMeRequestSchema.safeParse(input)
  if (!parsed.success) {
    const message = parsed.error.issues.map(issue => issue.message).join('. ')
    throw new ApiError(400, 'INVALID_INPUT', '', message)
  }
  const response = await request('/auth/me', authMeResponseSchema, {
    method: 'PATCH',
    auth: true,
    body: parsed.data,
  })
  return response.data
}

export async function logout(): Promise<void> {
  await request('/auth/logout', { parse: () => undefined }, { method: 'POST', csrf: true })
}
