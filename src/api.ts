import type { CaseFacts, Criterion, Opinion } from './types'

export type ReplaySpeed = 1 | 10 | 60

export interface Row {
  tx_id: string
  timestamp: string
  sender: string
  receiver: string
  amount_usd: number
  payment_format: string
  score: number | null
  rank: number | null
  rule_hits: { rule_id: string; reason: string }[]
  criteria: Criterion[]
  cluster_id: string | null
  review: { opinion: Opinion; created_at: string } | null
}

export interface Snapshot {
  type: 'snapshot'
  day: string
  t: string
  processed_until: string
  lag_seconds: number
  playing: boolean
  speed: ReplaySpeed
  closed: boolean
  k: number
  model_run_id: string
  processed: number
  queue_status: 'provisional' | 'confirmed'
  queue_top: Row[]
  n_rule_hits: number
  n_rule_in_queue: number
  n_rule_outside: number
  rule_outside_recent: Row[]
  n_clusters: number | null
  dropped: string[]
}

export interface DayQueue {
  day: string
  k: number
  model_run_id: string
  n_rule_hits: number
  n_rule_in_queue: number
  n_rule_outside: number
  n_clusters: number
  items: Row[]
}

export interface Related {
  anchor: Row
  related: {
    row: Row
    rank: number
    relation: string
    method: 'simple_direct' | 'simple_hop' | 'learned'
  }[]
  n_more: number
  visible_until: string
}

export interface ReviewInput {
  tx_id: string
  opinion: Opinion
  reason: string
  /** 의견 작성자 이름(선택, API v3.2). 인증 없이 이름만 받는다 */
  by?: string
}

export interface SavedReview extends Omit<ReviewInput, 'by'> {
  id: number
  day: string
  related_tx_ids: string[]
  visible_until: string
  alert_received_at: string | null
  created_at: string
  by?: string | null
}

export interface ModelCard {
  model_run_id: string
  model: string
  train_period: string | null
  data_version: string
  val_metrics: Record<string, number>
  created_at?: string
  seed?: number
  commit: string | null
}

function errorMessage(detail: unknown): string | undefined {
  if (typeof detail === 'string') return detail.trim() ? detail : undefined
  if (!Array.isArray(detail)) return undefined
  const messages = detail.flatMap((entry: unknown) => {
    if (entry && typeof entry === 'object' && 'msg' in entry && typeof entry.msg === 'string') {
      const message = entry.msg.trim()
      return message ? [message] : []
    }
    return []
  })
  return messages.length ? messages.join(', ') : undefined
}

export class ApiError extends Error {
  readonly status: number
  readonly detail: unknown

  constructor(status: number, detail: unknown) {
    super(errorMessage(detail) ?? `서버 요청에 실패했습니다 (HTTP ${status}).`)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

export function replaySocketUrl(): string {
  const configured = import.meta.env.VITE_WS_URL?.trim()
  if (configured) return configured
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return protocol + '//' + window.location.host + '/ws/replay'
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const base = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '') || '/api'
  const response = await fetch(base + path, options)
  if (response.ok) return response.json() as Promise<T>
  const body: unknown = await response.json().catch(() => null)
  const detail = body && typeof body === 'object' && 'detail' in body ? body.detail : response.statusText
  throw new ApiError(response.status, detail)
}

function post<T>(path: string, body?: object): Promise<T> {
  return request<T>(path, body === undefined ? { method: 'POST' } : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export const getDays = (signal?: AbortSignal) => request<string[]>('/days', { signal })
export const getReplayState = (signal?: AbortSignal) => request<Snapshot>('/replay/state', { signal })
export const load = (day: string, start?: string) => post<Snapshot>('/replay/load', { day, start })
export const play = () => post<Snapshot>('/replay/play')
export const pause = () => post<Snapshot>('/replay/pause')
export const setSpeed = (minutes: ReplaySpeed) => post<Snapshot>('/replay/speed', { minutes_per_sec: minutes })
export const getQueue = (day: string, signal?: AbortSignal) =>
  request<DayQueue>(`/days/${encodeURIComponent(day)}/queue`, { signal })
export const getRuleOutside = (day: string, signal?: AbortSignal) =>
  request<DayQueue>(`/days/${encodeURIComponent(day)}/rule-outside`, { signal })
export const getRelated = (id: string, signal?: AbortSignal) =>
  request<Related>(`/transactions/${encodeURIComponent(id)}/related`, { signal })
export const getCaseFacts = (id: string, signal?: AbortSignal) =>
  request<CaseFacts>(`/transactions/${encodeURIComponent(id)}/case-facts`, { signal })
export const postReview = (review: ReviewInput) => post<SavedReview>('/reviews', review)
export const getReviews = (day: string, signal?: AbortSignal) =>
  request<SavedReview[]>(`/reviews?${new URLSearchParams({ day })}`, { signal })
export const getHistory = (id: string, signal?: AbortSignal) =>
  request<SavedReview[]>(`/reviews/${encodeURIComponent(id)}/history`, { signal })
export const getModels = (signal?: AbortSignal) => request<ModelCard[]>('/models', { signal })
