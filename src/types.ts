/** 담당자 의견 — 설계 문서 5-1 / D-F5 (우선 보고 검토 / 추가 조사 / 제외) */
export type Opinion = 'priority_report' | 'investigate' | 'exclude'

/** AI 권고 — D-I4 (담당자 결정과 분리; AI는 제외를 권고하지 않음) */
export type AiRecommendation = 'recommend_priority_review' | 'recommend_investigation'

/** 거래 한 건. 시각은 그날 0시부터 지난 분(minute). */
export interface Txn {
  id: string
  minute: number
  from: string
  to: string
  usd: number
  format: string
}

/** 검토 기준 ①~⑤ — 분산 송금 · 입금 후 송금 · 연쇄 이동 · 금액 급증 · 여러 계좌에서 모임 */
export type Criterion = 1 | 2 | 3 | 4 | 5

/** 규칙 적중 내역 (INTERFACE_SPEC §1: rule_hits_v<번호>.parquet) */
export interface RuleHit {
  rule_id: string
  reason_text: string
}

/**
 * 상위 K(500) 통합 목록 한 건 (가)
 * 모델 위험 점수(score) 내림차순 · 동점 tx_id 오름차순 정렬.
 * 규칙에 걸린 거래는 순위를 바꾸지 않고 rule_hits 배지로만 표시한다(D-D4).
 */
export interface UnifiedCase {
  id: string
  tx_id: string
  case_id: string
  name: string
  score: number
  rank_in_day: number
  model_run_id: string
  criteria: Criterion[]
  cluster: string
  /** 큰 명조체로 보여 줄 한 문장 — 이 거래를 이어 보면 무슨 일이 있었나 */
  headline: string
  candidate: Txn
  evidence: Txn[]
  rule_hits: RuleHit[]
}

/** 상위 K(500) 통합 목록 밖 규칙 경보 — 보조 탭으로 분리 */
export interface OutOfListRuleAlert {
  id: string
  tx_id: string
  minute: number
  score: number
  rank_in_day: number
  rule_hits: RuleHit[]
  txn: Txn
}

/** 계좌의 지난 기록 — 판단할 때 함께 본다 */
export interface AccountHistory {
  firstSeen: string
  pastAlerts: number
  pastExcluded: number
  note?: string
}

export interface Day {
  key: string
  label: string
  k: number
  /** 위험 점수 내림차순 상위 K(500) 통합 목록 */
  cases: UnifiedCase[]
  /** 상위 K(500) 목록 바깥의 규칙 경보 */
  outOfListRules: OutOfListRuleAlert[]
  /** 목록 밖 규칙 경보 전체 건수. 화면에는 점수 상위 일부만 싣는다(없으면 outOfListRules.length) */
  outOfListTotal?: number
}

export interface Review {
  caseId: string
  opinion: Opinion
  reason: string
  /** 저장한 사람(역할) */
  by: string
  savedAt: string
}

/* ── D-I3: CaseFacts (case_facts.example.json) ── */

export interface CaseTx {
  tx_id: string
  timestamp: string
  sender: string
  receiver: string
  amount_paid: number
  payment_currency: string
  amount_received: number
  receiving_currency: string
  payment_format: string
  amount_usd: number
}

export interface CaseCriterionFact {
  id: Criterion
  met: boolean | null
  values: Record<string, number>
  evidence_tx_ids: string[]
}

export interface CaseRelatedTx {
  tx: CaseTx
  hop: number
  direction: 'in' | 'out'
  method: string
  relation: string
  after_target: boolean
}

export interface CaseFacts {
  /** 어느 은행에서 보이는 거래로 계산했나. 원본 은행 문자열(예 "070"), 전체 시야는 null (API v3.3) */
  view_bank?: string | null
  case_id: string
  as_of: string
  tx_time: string
  target: CaseTx
  score: number
  rank_in_day: number
  model_run_id: string
  criteria: CaseCriterionFact[]
  related: CaseRelatedTx[]
  aggregates: Record<string, number>
  unknowns: string[]
  criteria_version: string
}

/* ── D-I4 / D-I6 / D-I7: 분석 의견 & 검증 결과 (review_opinion.example.json) ── */

export interface OpinionFactSentence {
  text: string
  refs: string[]
}

export interface OpinionInferenceSentence {
  text: string
  basis_refs: string[]
}

export interface OpinionCriterionItem {
  id: Criterion
  text: string
  refs: string[]
}

export interface OpinionCitation {
  doc_id: string
  article?: string
  purpose: string
  quote?: string
}

export interface OpinionGeneratorMeta {
  mode: 'subagent' | 'api' | 'mock' | 'template'
  model: string
  runtime?: string
  prompt_version: string
  kb_version: string
}

export interface ReviewOpinion {
  case_id: string
  facts: OpinionFactSentence[]
  inferences: OpinionInferenceSentence[]
  criteria: OpinionCriterionItem[]
  citations: OpinionCitation[]
  missing_info: string[]
  additional_checks: string[]
  ai_recommendation: AiRecommendation
  generator: OpinionGeneratorMeta
}

export interface ValidationIssue {
  code: string
  where: string
  message: string
  severity: 'error' | 'warning'
}

export interface ValidationResult {
  ok: boolean
  issues: ValidationIssue[]
}

export type ReviewAssistStatus = 'pending' | 'ready' | 'failed' | 'blocked'

export interface ReviewAssistResponse {
  status: ReviewAssistStatus
  ai_assist: ReviewOpinion | null
  validation: ValidationResult
  generated_at: string
  as_of: string
}

/* ── D-I5: 보고서 초안 · 버전 (report_draft.schema.json) ── */

export type ReportVersionStatus = 'draft' | 'revised' | 'reviewed'

export interface ReportSuspicionBasis {
  criteria: { id: Criterion; name: string; met: boolean | null; summary: string }[]
  /** BE가 CaseFacts 값을 그대로 넣는다 — 목록 밖 거래 등으로 비어 올 수 있다 */
  model_score: number | null
  rank_in_day: number | null
  reviewer_opinion: {
    opinion: Opinion
    label: string
    reason: string
    by: string
    saved_at: string
  } | null
  narrative: string
}

export interface ReportSections {
  '1_institution': {
    institution_name: string
    department: string
    report_type: string
  }
  '2_date_place': {
    tx_time: string
    as_of: string
    payment_format: string
    channel_note: string
  }
  '3_counterparty': {
    sender: string
    receiver: string
    related_accounts: string[]
  }
  '4_transaction': {
    tx_id: string
    amount_paid: number
    payment_currency: string
    amount_received: number
    receiving_currency: string
    amount_usd: number
    aggregates_summary: string
  }
  '5_suspicion_basis': ReportSuspicionBasis
  '6_analysis_notes': {
    related_summary: string[]
    missing_info: string[]
    additional_checks: string[]
    reviewer_note?: string
  }
}

export interface ReportDraft {
  report_id: string
  case_id: string
  tx_id: string
  version: number
  status: ReportVersionStatus
  created_at: string
  as_of: string
  author: string
  reviewer: string | null
  sections: ReportSections
  citations: OpinionCitation[]
  validation: ValidationResult
  disclaimer: string
  previous_version: number | null
}
