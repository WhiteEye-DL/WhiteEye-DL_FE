import lawLabels from '../data/lawLabels.json'
import type { CaseCriterionFact, CaseFacts, Criterion } from '../types'

/** 데이터에 있는 개발용 이름을 화면에 쓰는 쉬운 말로 바꾼다. 모르는 이름은 감추지 않고 그대로 보여 준다. */

const MARKS = ['①', '②', '③', '④', '⑤']
export const criterionMark = (id: Criterion) => MARKS[id - 1]

const num = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

const VALUE_TEXT: Record<string, (n: number) => string> = {
  n_receivers: (n) => `24시간 동안 돈을 보낸 곳 ${num(n)}곳`,
  recv_usd_24h: (n) => `직전 24시간 받은 돈 ${num(n)}달러`,
  amount_usd: (n) => `이번 송금 ${num(n)}달러`,
  recv_ratio: (n) => `받은 돈이 이번 송금의 ${num(Math.round(n * 100))}%`,
  chain_depth: (n) => `거쳐 온 계좌 ${num(n)}단계`,
  n_prior_sends: (n) => `이전 송금 ${num(n)}건`,
  prior_median_usd: (n) => `평소 송금(중앙값) ${num(n)}달러`,
  usd_to_median_ratio: (n) => `평소의 ${num(Math.round(n * 10) / 10)}배`,
  n_senders_to_receiver: (n) => `24시간 동안 받는 계좌로 돈을 보낸 곳 ${num(n)}곳`,
}

export function criterionValues(values: Record<string, number | null>): string {
  return Object.entries(values)
    .map(([key, value]) => (value === null ? null : VALUE_TEXT[key]?.(value) ?? `${key} ${num(value)}`))
    .filter(Boolean).join(' · ')
}

/** 「판단 불가」의 이유. 은행 한 곳의 시야에서는 이력이 적어서가 아니라 다른 은행 계좌라서 못 보는 경우가 있다. */
export function unknownReason(criterion: Pick<CaseCriterionFact, 'id'>, viewBank: string | null | undefined): string {
  if (criterion.id === 5 && viewBank) return '받는 계좌가 다른 은행 계좌라 들어온 돈을 다 볼 수 없음'
  if (criterion.id === 3 && viewBank) return '흐름이 다른 은행 계좌에서 끊겨 더 볼 수 없음'
  if (criterion.id === 4) return '비교할 이전 송금이 부족함'
  return '데이터가 부족함'
}

const FORMATS: Record<string, string> = {
  Cheque: '수표', Cash: '현금', ACH: '계좌 이체(ACH)', Wire: '전신 송금', 'Credit Card': '신용카드',
  Reinvestment: '재투자', Bitcoin: '비트코인',
}
export const formatLabel = (format: string) => FORMATS[format] ?? format

const TX_FIELDS: Record<string, string> = {
  timestamp: '거래 시각', sender: '보낸 계좌', receiver: '받은 계좌', amount_paid: '보낸 금액', amount_received: '받은 금액',
  amount_usd: '달러 환산 금액', payment_currency: '통화', receiving_currency: '받은 통화', payment_format: '지급 방식',
  tx_id: '거래 번호',
}

/**
 * 문장의 근거 위치(tx:… · agg:… · crit:…)를 값이 붙은 짧은 말로(예 「거래 시각 13:05」). 같은 것은 한 번만.
 * 거래 사실(facts)에서 값을 못 찾으면 이름만 보인다. 모르는 위치는 감추지 않고 그대로.
 */
export function refEvidence(refs: readonly string[], facts: Pick<CaseFacts, 'target' | 'related' | 'aggregates' | 'criteria'> | null): string[] {
  const txs = facts ? [facts.target, ...facts.related.map((r) => r.tx)] : []
  return [...new Set(refs.map((ref) => {
    const crit = /^crit:([1-5])(?:\.(\w+))?$/.exec(ref)
    if (crit) {
      const label = `검토 기준 ${MARKS[Number(crit[1]) - 1]}`
      const value = crit[2] && facts?.criteria.find((c) => c.id === Number(crit[1]))?.values[crit[2]]
      return typeof value === 'number' && crit[2] ? [label, criterionValues({ [crit[2]]: value })].join(' ') : label
    }
    const tx = /^tx:([^.]+)\.(\w+)$/.exec(ref)
    if (tx) {
      const label = TX_FIELDS[tx[2]]
      if (!label) return ref
      const row = txs.find((t) => t.tx_id === tx[1]) as Record<string, string | number> | undefined
      const value = row ? txValue(tx[2], row) : null
      return value ? `${label} ${value}` : label
    }
    const agg = /^agg:(sender|receiver)_(in|out)_24h_(count|usd_sum)$/.exec(ref)
    if (agg) {
      const head = `${agg[1] === 'sender' ? '보낸' : '받은'} 계좌 24시간 ${agg[2] === 'in' ? '입금' : '출금'}`
      const value = facts?.aggregates[ref.slice(4)]
      if (agg[3] === 'count') return typeof value === 'number' ? `${head} ${num(value)}건` : `${head} 건수`
      return typeof value === 'number' ? `${head}액 ${num(value)}달러` : `${head}액`
    }
    return ref
  }))]
}

function txValue(field: string, tx: Record<string, string | number>): string | null {
  const v = tx[field]
  if (v === undefined || v === null || v === '') return null
  if (field === 'timestamp') return String(v).slice(11, 16) || null
  if (field === 'amount_paid') return `${num(Number(v))} ${tx.payment_currency}`
  if (field === 'amount_received') return `${num(Number(v))} ${tx.receiving_currency}`
  if (field === 'amount_usd') return `${num(Number(v))}달러`
  if (field === 'sender' || field === 'receiver') return plainAccounts(String(v))
  if (field === 'payment_format') return formatLabel(String(v))
  if (field === 'tx_id') return String(v)
  return String(v)
}

/** 근거 위치를 이름만으로(값 없이). 거래 사실이 없을 때 */
export const refLabels = (refs: readonly string[]) => refEvidence(refs, null)

/** BE가 만든 문장의 「심사」를 화면 용어로 바꾼다. 보여 줄 때만 쓰고, 담당자가 쓴 글과 법령 원문에는 쓰지 않는다. */
export const reviewTerms = (text: string) => text.replaceAll('심사 기준', '검토 기준').replaceAll('심사 의견', '분석 의견')

/** 작성자 이름 뒤의 프롬프트 버전 표기를 화면에서만 뺀다(비교 · 저장 값은 그대로). */
export const authorLabel = (author: string) => author.replace(/^(AI 초안 생성기) \(.*\)$/, '$1')

/** 관계망 그림용 짧은 계좌 이름. 끝 4자리만 보이고, 겹치는 계좌가 있으면 구분될 때까지 늘린다. */
export function shortAccounts(ids: readonly string[]): Map<string, string> {
  const tail = (id: string, n: number) => (id.length <= n + 2 ? id : '…' + id.slice(-n))
  return new Map(ids.map((id) => {
    let n = 4
    while (n < id.length && ids.some((other) => other !== id && tail(other, n) === tail(id, n))) n += 1
    return [id, tail(id, n)]
  }))
}

/** 은행 시야에서는 R-03 · R-05가 일부 거래만 보고 판단한 결과다. 시야를 모르거나 전체 시야면 붙이지 않는다. */
export const ruleScopeNote = (viewBank: string | null | undefined) =>
  viewBank ? `R-03 · R-05는 ${viewBank} 은행에서 보이는 거래만으로 판단했어요.` : null

/** 케이스 ID(C-YYYYMMDD-…)에서 「9월 7일」. 형식이 다르면 빈 문자열 — 화면에는 케이스 ID 대신 날짜를 보인다 */
export function caseDayLabel(caseId: string): string {
  const m = /^C-\d{4}(\d{2})(\d{2})-/.exec(caseId)
  return m ? `${Number(m[1])}월 ${Number(m[2])}일` : ''
}

/** 「9월 7일 01:46」. 날짜를 모르면 시각만 */
export const dayTime = (caseId: string, time: string) => [caseDayLabel(caseId), time].filter(Boolean).join(' ')

export const SCORE_HELP = '위험 점수는 모델이 매긴 상대 값이에요. 높을수록 먼저 보고, 0보다 작을 수도 있어요. 확률이나 확정 판정이 아니에요.'

/** 「은행:계좌」(예 11:8000A1)를 「계좌(은행)」로 풀어 쓴다. 시각(13:05)처럼 뒤가 짧은 것은 건드리지 않는다. 생성 문장에만 쓰고 담당자 글에는 쓰지 않는다. */
export const plainAccounts = (text: string) =>
  text.replace(/\b(\d{1,4}):([0-9A-Za-z]{5,})\b/g, (_, bank: string, account: string) => `${account}(${bank}번 은행)`)

/** 법령 조각 ID(예 FTRA_Act-제4조-1)를 법 이름 · 조 · 제목으로. 대응표에 없으면 ID 그대로. */
export const lawLabel = (docId: string) => (lawLabels.labels as Record<string, string>)[docId] ?? docId

/** 생성 문장 끝에 붙은 「담당자 의견: … — 사유」는 담당자 글이라, 그 앞까지만 계좌 표기를 푼다. */
export function plainGenerated(text: string): string {
  const at = text.lastIndexOf('담당자 의견: ')
  return at < 0 ? plainAccounts(text) : plainAccounts(text.slice(0, at)) + text.slice(at)
}

/** 보고서의 「그날 위험 순위 N위 (점수 0.12)」 — 순위 · 점수가 비어 오면 「—」로 둔다(인쇄가 멈추지 않게) */
export function rankScoreText(rank: number | null | undefined, score: number | null | undefined, scoreLabel = '점수'): { rank: string; score: string } {
  const r = typeof rank === 'number' && Number.isFinite(rank) ? `${rank}위` : '—'
  const sc = typeof score === 'number' && Number.isFinite(score) ? score.toFixed(2) : '—'
  return { rank: r, score: `${scoreLabel} ${sc}` }
}
