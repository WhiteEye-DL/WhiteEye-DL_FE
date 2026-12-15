import { CRITERIA } from '../../data/sample'
import type { CaseFacts, Criterion } from '../../types'
import { criterionMark, criterionValues } from '../../ui/plainText'

/** 담당자 판단 사유에 넣을 수 있는 근거 요소 하나. label은 고를 때, phrase는 사유 칸에 들어가는 보고 어투 */
export interface ReasonOption {
  key: string
  order: number
  label: string
  /** 고르는 칸에서 굵게 보일 이름과 그 아래 값 */
  title: string
  detail: string
  phrase: string
}

const num = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

/** 24시간 입출금 한 줄. 건수 · 금액 중 있는 것만 */
function flow(facts: CaseFacts, side: 'sender' | 'receiver', dir: 'in' | 'out'): { amount: string } | null {
  const count = facts.aggregates[`${side}_${dir}_24h_count`]
  const sum = facts.aggregates[`${side}_${dir}_24h_usd_sum`]
  if (!(count > 0) && !(sum > 0)) return null
  return { amount: [count > 0 ? `${num(count)}건` : null, sum > 0 ? `${num(sum)}달러` : null].filter(Boolean).join(' · ') }
}

/**
 * 거래 사실에서 사유로 고를 거리를 뽑는다. 해당한 검토 기준(해당 안 함 · 판단 불가는 뺌) → 대상 거래 금액 → 24시간 입출금 순.
 * 문장을 대신 쓰는 게 아니라, 담당자가 고른 사실만 보고 어투로 옮긴다(결정은 담당자가 고름).
 */
export function reasonOptions(facts: CaseFacts | null | undefined): ReasonOption[] {
  if (!facts) return []
  const out: ReasonOption[] = []
  for (const c of [...facts.criteria].sort((a, b) => a.id - b.id)) {
    if (c.met !== true) continue
    const name = CRITERIA[c.id as Criterion]
    const values = criterionValues(c.values)
    const mark = criterionMark(c.id)
    out.push({
      key: `crit-${c.id}`, order: c.id,
      label: `검토 기준 ${mark} ${name}${values ? ` (${values})` : ''}`,
      title: `검토 기준 ${mark} ${name}`, detail: values ?? '',
      phrase: `검토 기준 ${mark}(${name})에 해당함${values ? `(${values})` : ''}`,
    })
  }
  const t = facts.target
  out.push({
    key: 'amount', order: 10,
    label: `대상 거래 금액 ${num(t.amount_paid)} ${t.payment_currency}`,
    title: '대상 거래 금액', detail: `${num(t.amount_paid)} ${t.payment_currency}`,
    phrase: `대상 거래 금액은 ${num(t.amount_paid)} ${t.payment_currency}임`,
  })
  const flows: [side: 'sender' | 'receiver', dir: 'in' | 'out'][] = [['sender', 'in'], ['sender', 'out'], ['receiver', 'in'], ['receiver', 'out']]
  flows.forEach(([side, dir], i) => {
    const f = flow(facts, side, dir)
    if (!f) return
    const who = side === 'sender' ? '보낸 계좌' : '받은 계좌'
    const io = dir === 'in' ? '입금' : '출금'
    out.push({
      key: `${side}-${dir}`, order: 20 + i,
      label: `${who} 24시간 ${io} ${f.amount}`,
      title: `${who} 24시간 ${io}`, detail: f.amount,
      phrase: `${who}${dir === 'in' ? '로' : '에서'} 직전 24시간 동안 ${f.amount}${f.amount.endsWith('건') ? '이' : '가'} ${io}됨`,
    })
  })
  return out
}

/** 고른 요소를 목록 순서대로 이어 보고 어투 문장으로. 아무것도 없으면 빈 문자열 */
export function reasonDraft(picked: readonly ReasonOption[]): string {
  if (picked.length === 0) return ''
  return [...picked].sort((a, b) => a.order - b.order).map((o) => o.phrase).join('. ') + '.'
}
