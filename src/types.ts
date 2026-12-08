/** 담당자 의견 — 설계 문서 5-1 (우선 보고 검토 / 추가 조사 / 제외) */
export type Opinion = 'priority_report' | 'investigate' | 'exclude'

/** 거래 한 건. 시각은 그날 0시부터 지난 분(minute). */
export interface Txn {
  id: string
  minute: number
  from: string
  to: string
  usd: number
  format: string
}

/** 심사 기준 ①~④ — 분산 송금 · 입금 후 송금 · 연쇄 이동 · 금액 급증 */
export type Criterion = 1 | 2 | 3 | 4

/** 규칙은 통과했지만 AI가 다시 고른 거래 (S-01 목록 한 줄 + S-02 상세) */
export interface AiCase {
  id: string
  name: string
  score: number
  criteria: Criterion[]
  cluster: string
  /** 큰 명조체로 보여 줄 한 문장 — 이 거래를 이어 보면 무슨 일이 있었나 */
  headline: string
  candidate: Txn
  evidence: Txn[]
}

/** 기존(모의) 규칙이 잡은 거래 */
export interface RuleAlert {
  id: string
  minute: number
  rule: string
  text: string
  txn: Txn
}

/** 계좌의 지난 기록 — 판단할 때 함께 본다 */
export interface AccountHistory {
  firstSeen: string
  pastAlerts: number
  pastExcluded: number
  note?: string
}

/** 목록 한 줄 — 규칙 경보와 AI 후보를 한 목록에 */
export type QueueItem =
  | { kind: 'ai'; id: string; minute: number; usd: number; score: number; cluster: string; data: AiCase }
  | { kind: 'rule'; id: string; minute: number; usd: number; rule: string; data: RuleAlert }

export interface Day {
  key: string
  label: string
  k: number
  /** 그날 실제 규칙 경보 수 (시안에서는 목록에 몇 건만 보여 줌) */
  ruleTotal: number
  rules: RuleAlert[]
  cases: AiCase[]
}

export interface Review {
  caseId: string
  opinion: Opinion
  reason: string
  /** 저장한 사람(역할) */
  by: string
  savedAt: string
}
