// 재혁 12/15 건의 5: 근거 요소를 고르면 판단 사유 칸에 보고 어투 문장이 채워지고, 담당자가 고칠 수 있다
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { DecisionPanel } from '../src/features/report/DecisionPanel'
import { reasonDraft, reasonOptions } from '../src/features/report/reasonDraft'
import { EXAMPLE_CASE_FACTS_TX100 } from '../src/data/reviewReports'
import type { CaseFacts, Opinion } from '../src/types'

afterEach(cleanup)

const facts: CaseFacts = {
  ...EXAMPLE_CASE_FACTS_TX100,
  aggregates: { sender_in_24h_count: 3, sender_in_24h_usd_sum: 11500, sender_out_24h_count: 2, sender_out_24h_usd_sum: 21600 },
  criteria: [
    { id: 1, met: true, values: { n_receivers: 4 }, evidence_tx_ids: [] },
    { id: 2, met: false, values: {}, evidence_tx_ids: [] },
    { id: 4, met: null, values: {}, evidence_tx_ids: [] },
  ],
}

describe('reasonOptions · reasonDraft', () => {
  it('해당한 기준 · 금액 · 24시간 입출금만 고를 거리로 내놓는다(해당 안 함 · 판단 불가는 빼고)', () => {
    expect(reasonOptions(facts).map((o) => o.label)).toEqual([
      '검토 기준 ① 분산 송금 (24시간 동안 돈을 보낸 곳 4곳)',
      '대상 거래 금액 12,500 US Dollar',
      '보낸 계좌 24시간 입금 3건 · 11,500달러',
      '보낸 계좌 24시간 출금 2건 · 21,600달러',
    ])
  })

  it('고른 순서와 상관없이 목록 순서대로 보고 어투 문장을 만든다', () => {
    const [crit, amount, , out] = reasonOptions(facts)
    expect(reasonDraft([out, crit, amount])).toBe(
      '검토 기준 ①(분산 송금)에 해당함(24시간 동안 돈을 보낸 곳 4곳). 대상 거래 금액은 12,500 US Dollar임. ' +
      '보낸 계좌에서 직전 24시간 동안 2건 · 21,600달러가 출금됨.',
    )
    expect(reasonDraft([])).toBe('')
    const onlyCount = reasonOptions({ ...facts, criteria: [], aggregates: { receiver_in_24h_count: 2 } })
    expect(reasonDraft(onlyCount)).toBe('대상 거래 금액은 12,500 US Dollar임. 받은 계좌로 직전 24시간 동안 2건이 입금됨.')
  })
})

function Harness({ initial = '' }: { initial?: string }) {
  const [reason, setReason] = useState(initial)
  const [opinion, setOpinion] = useState<Opinion | null>(null)
  return (
    <DecisionPanel recommendation={null} savedReview={undefined} author="담당자" opinion={opinion} reason={reason}
      savedMessage={null} facts={facts} onAuthor={() => undefined} onOpinion={setOpinion} onReason={setReason}
      onSubmit={(e) => e.preventDefault()} />
  )
}

describe('담당자 결정 — 사유 입력 도움', () => {
  it('근거 요소를 골라 「문장 넣기」를 누르면 사유 칸 끝에 붙고, 결정은 고르지 않는다', () => {
    render(<Harness initial="직접 쓴 메모" />)
    fireEvent.click(screen.getByText('사유 입력 도움'))
    fireEvent.click(screen.getByRole('checkbox', { name: /검토 기준 ①/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /대상 거래 금액/ }))
    fireEvent.click(screen.getByRole('button', { name: '고른 근거 2개로 문장 넣기' }))
    const box = screen.getByLabelText('담당자 판단 사유') as HTMLTextAreaElement
    expect(box.value).toBe('직접 쓴 메모\n검토 기준 ①(분산 송금)에 해당함(24시간 동안 돈을 보낸 곳 4곳). 대상 거래 금액은 12,500 US Dollar임.')
    expect(screen.getAllByRole('radio').every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true)
    fireEvent.change(box, { target: { value: '고친 사유' } })
    expect(box.value).toBe('고친 사유')
  })

  it('아무것도 안 고르면 넣기 버튼이 잠기고, 거래 사실이 없으면 도움 칸이 없다', () => {
    render(<Harness />)
    fireEvent.click(screen.getByText('사유 입력 도움'))
    expect((screen.getByRole('button', { name: '근거를 고르면 문장을 넣을 수 있어요' }) as HTMLButtonElement).disabled).toBe(true)
    cleanup()
    render(<DecisionPanel recommendation={null} savedReview={undefined} author="" opinion={null} reason="" savedMessage={null}
      onAuthor={() => undefined} onOpinion={() => undefined} onReason={() => undefined} onSubmit={() => undefined} />)
    expect(screen.queryByText('사유 입력 도움')).toBeNull()
  })
})
