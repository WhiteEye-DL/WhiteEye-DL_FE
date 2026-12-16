import type { AiRecommendation, CaseFacts, Criterion, Opinion, OpinionCitation, ReviewOpinion, ValidationResult } from './types'
import { identityHeaders } from './app/identity'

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
  /** 점수를 낸 조건 · 상태 · 은행 시야(null은 전체 시야). 예전 카드에는 없다 */
  scenario?: ResearchScenario
  status?: ResearchStatus
  view_bank?: string | null
  note?: string
}

function errorMessage(detail: unknown): string | undefined {
  if (typeof detail === 'string') return detail.trim() ? detail : undefined
  if (!Array.isArray(detail)) return undefined
  const messages = detail.flatMap((entry: unknown) => {
    if (entry && typeof entry === 'object' && 'msg' in entry && typeof entry.msg === 'string') {
      // FastAPI 검증 오류 문구 앞의 'Value error, '는 화면에 필요 없다
      const message = entry.msg.replace(/^Value error,\s*/, '').trim()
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
  const headers = new Headers(options?.headers)
  for (const [name, value] of Object.entries(identityHeaders())) headers.set(name, value)
  const response = await fetch(base + path, { ...options, headers })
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

/* 연구 결과 (읽기 전용, 공통 명세 INTERFACE §7-3 · BE API v3.4) — 연구 화면 S1 · S2에서만 쓴다 */
/** pooled = 전체 은행 통합 학습 · 은행 시야 평가(메인 실험, 공통 명세 v0.6.2 · BE API v3.12) */
export type ResearchScenario = 'A' | 'B1' | 'C-ref' | 'pooled'
/** 예비 · 확정 · 미실행 · 참고(C-ref처럼 조건이 다른 결과) */
export type ResearchStatus = 'preliminary' | 'final' | 'not_run' | 'reference'

export interface ResearchRun {
  run_id: string
  bank_id: string
  scenario: ResearchScenario
  model_id: string
  data_version?: string
  training_scope: string
  evaluation_scope: string
  candidate_count: number | null
  status: ResearchStatus
  created_at: string
  notes?: string | null
  /** 학습 시드. 한 묶음에 시드 하나면 시드별 결과 */
  seeds?: number[]
}

export interface ResearchMetric {
  bank_id: string
  scenario: ResearchScenario
  model_id: string
  day: string
  k: number
  /** K ÷ 그날 후보 거래 수 */
  k_ratio: number | null
  n_candidates: number | null
  n_positives: number | null
  n_reviewed: number | null
  n_tp: number | null
  ap: number | null
  recall_at_k: number | null
  precision_at_k: number | null
  status: ResearchStatus
  run_id: string
}

export interface ResearchCaseRow {
  bank_id: string
  tx_id: number
  day: string
  scenario: ResearchScenario
  model_id: string
  /** 은행 관여 후보 안에서 다시 매긴 순위 */
  rank_in_bank: number | null
  /** 전체 시야 순위 — C-ref 행에만 있음 */
  rank_global?: number | null
  score: number | null
  in_top_k: boolean | null
  k: number
  status: ResearchStatus
  run_id: string
}

const researchQuery = (params: Record<string, string | number | undefined>) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)])).toString()

export const getResearchRuns = (params: { bank_id?: string; scenario?: ResearchScenario } = {}, signal?: AbortSignal) =>
  request<ResearchRun[]>(`/research/runs?${researchQuery(params)}`, { signal })
export const getResearchMetrics = (params: { bank_id?: string; day?: string; k?: number } = {}, signal?: AbortSignal) =>
  request<ResearchMetric[]>(`/research/metrics?${researchQuery(params)}`, { signal })
export const getCaseComparison = (params: { tx_id: string; day?: string; bank_id?: string }, signal?: AbortSignal) =>
  request<ResearchCaseRow[]>(`/research/case-comparison?${researchQuery(params)}`, { signal })

/* ── 분석 의견 초안 (ReviewAssist) · 모의 보고서 (Report) — BE API v3.2 ── */

export interface AssistSentence {
  where: string
  /** 검증 실패 문장은 원문 없이 위치 · 코드만 온다 */
  text?: string
  /** 숨긴 문장(검증 실패)은 status 없이 where · codes만 온다 */
  status?: 'ok' | 'warning' | 'blocked'
  codes: string[]
}

export interface BeReviewAssist {
  status: 'ready' | 'blocked' | 'failed'
  mode: string
  kb_version?: string | null
  as_of: string
  generated_at: string
  ai_assist: (Omit<ReviewOpinion, 'generator'> & {
    /** 템플릿 생성기는 model · kb_version이 null */
    generator: { mode?: string; model?: string | null; runtime?: string | null; prompt_version?: string | null; kb_version?: string | null }
  }) | null
  /** 생성 결과가 없으면 null */
  validation: ValidationResult | null
  sentences: AssistSentence[]
  facts_replaced_by_template: boolean
}

export interface BeReportCriterion {
  id: Criterion
  name: string
  values: Record<string, number | null>
  evidence_tx_ids: string[]
}

export interface BeReport {
  report_id: string
  case_id: string
  tx_id: string
  version: number
  previous_version: number | null
  status: 'draft' | 'revised' | 'reviewed'
  created_at: string
  as_of: string
  author: string
  reviewer: string | null
  sections: {
    '1_institution': { name: string }
    '2_date_place': { tx_time: string; day: string; channel: string }
    '3_counterparty': { sender: string; receiver: string }
    '4_transaction': {
      amount_paid: number; payment_currency: string; amount_received: number
      receiving_currency: string; amount_usd: number; payment_format: string
    }
    '5_suspicion_basis': {
      criteria: BeReportCriterion[]
      model_score: number | null
      rank_in_day: number | null
      model_run_id: string
      reviewer_opinion: { opinion: Opinion; reason: string; created_at: string; by?: string | null }
      narrative: string
      reviewer_narrative: string
      ai_recommendation?: AiRecommendation | null
    }
    '6_analysis_notes': {
      related: { tx_id: string; hop: number; relation: string; after_target: boolean }[]
      unknowns: string[]
      notes: string
    }
  }
  citations: OpinionCitation[]
  validation: ValidationResult
  disclaimer: string
  validation_state?: 'validated' | 'needs_revalidation'
  edit_reason: string | null
}

export interface ReportEditInput {
  author: string
  base_version: number
  reviewer?: string
  reviewer_narrative?: string
  notes?: string
  edit_reason?: string
  status?: 'revised' | 'reviewed'
}

const tx = (id: string) => `/transactions/${encodeURIComponent(id)}`

export const getReviewAssist = (id: string, signal?: AbortSignal) => request<BeReviewAssist>(tx(id) + '/review-assist', { signal })
export const postReviewAssist = (id: string) => post<BeReviewAssist>(tx(id) + '/review-assist')
export const getTxReport = (id: string, signal?: AbortSignal) => request<BeReport>(tx(id) + '/report', { signal })
export const postReport = (id: string) => post<BeReport>('/reports', { tx_id: id })
export const getReportVersions = (reportId: string, signal?: AbortSignal) =>
  request<BeReport[]>(`/reports/${encodeURIComponent(reportId)}/versions`, { signal })
export const putReport = (reportId: string, body: ReportEditInput) =>
  request<BeReport>(`/reports/${encodeURIComponent(reportId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
