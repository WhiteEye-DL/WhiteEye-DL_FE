// 재혁 12/15 건의: 근거 칩이 빈 칸처럼 보임 · 칩 이름이 김 · 법령 상세 정보에 원문 · 해외 자료 요약 · 링크
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { AssistPanel } from '../src/features/report/AssistPanel'
import { EXAMPLE_CASE_FACTS_TX100, type FilteredAssistView } from '../src/data/reviewReports'
import type { CaseFacts, ReviewAssistResponse } from '../src/types'
import { refEvidence } from '../src/ui/plainText'

afterEach(cleanup)

const facts: CaseFacts = {
  ...EXAMPLE_CASE_FACTS_TX100,
  aggregates: { sender_in_24h_count: 3, sender_in_24h_usd_sum: 4000, receiver_out_24h_count: 0 },
  criteria: [{ id: 1, met: true, values: { n_receivers: 5 }, evidence_tx_ids: [] }],
}

describe('refEvidence — 근거에 값을 붙여 쉬운 말로', () => {
  it('거래 · 집계 · 기준 근거를 값과 함께 짧게 보인다', () => {
    expect(refEvidence([
      'tx:100.timestamp', 'tx:100.amount_paid', 'tx:100.sender', 'tx:100.payment_format',
      'agg:sender_in_24h_count', 'agg:sender_in_24h_usd_sum', 'agg:receiver_out_24h_count', 'crit:1.n_receivers',
    ], facts)).toEqual([
      '거래 시각 13:05', '보낸 금액 12,500 US Dollar', '보낸 계좌 8000A1(11번 은행)', '지급 방식 계좌 이체(ACH)',
      '보낸 계좌 24시간 입금 3건', '보낸 계좌 24시간 입금액 4,000달러', '받은 계좌 24시간 출금 0건', '검토 기준 ① 24시간 동안 돈을 보낸 곳 5곳',
    ])
  })

  it('값을 못 찾으면 이름만, 같은 것은 한 번만', () => {
    expect(refEvidence(['tx:999.amount_paid', 'tx:999.amount_paid', 'agg:sender_out_24h_usd_sum', 'crit:4.n_prior_sends'], facts))
      .toEqual(['보낸 금액', '보낸 계좌 24시간 출금액', '검토 기준 ④'])
    expect(refEvidence(['unknown:x'], null)).toEqual(['unknown:x'])
  })
})

const response = {
  status: 'ready',
  ai_assist: { generator: { mode: 'stored', prompt_version: 'p1' } },
  validation: { ok: true, issues: [] },
  generated_at: '2022-09-08T00:00:00', as_of: '2022-09-08T00:00:00',
} as unknown as ReviewAssistResponse

const filtered: FilteredAssistView = {
  visibleFacts: [{ text: '13:05에 12,500 US Dollar를 보냈다.', refs: ['tx:100.timestamp', 'tx:100.amount_paid'] }],
  usedTemplateFallback: false, hiddenErrors: [], warnings: [],
  visibleInferences: [{ text: '분산 송금 유형과 비슷하다.', basis_refs: ['crit:1.n_receivers'] }],
  visibleCriteria: [],
  visibleCitations: [
    { doc_id: 'FTRA_Rep-제4조-1', article: '제4조 제1항', purpose: '의심거래 판단 기준' },
    { doc_id: 'FFIEC_APPX_F', purpose: '해외 의심 징후 예시' },
  ],
  visibleMissingInfo: [], visibleAdditionalChecks: [],
}

const panel = () => render(
  <AssistPanel response={response} filtered={filtered} facts={facts} showErrorDetails={false}
    onToggleErrors={() => undefined} onRetry={() => undefined} sourceLabel="저장본" />,
)

describe('AI 분석 의견 패널', () => {
  it('문장 아래 근거는 「근거」 아래 값과 함께 보이고 입력 칸 모양(code)이 아니다', () => {
    const { container } = panel()
    const refs = container.querySelectorAll('[data-evidence]')
    expect(refs).toHaveLength(2)
    expect(refs[0].textContent).toBe('근거거래 시각 13:05보낸 금액 12,500 US Dollar')
    // 검토 기준은 「검토 기준 ①」 칩만 보이고, 이 거래 값은 설명(aria-describedby)과 마우스 풍선에
    expect(refs[1].querySelector('[aria-describedby]')?.textContent).toBe('검토 기준 ①')
    expect(refs[1].textContent).toContain('이 거래: 24시간 동안 돈을 보낸 곳 5곳')
    expect(container.querySelector('[data-evidence] code')).toBeNull()
  })

  it('상세 정보를 펼치면 인용한 조 · 항의 원문이 보인다(ID는 작게)', async () => {
    panel()
    // 국내 · 해외 섹션에 「상세 정보」가 하나씩 — 국내가 먼저
    fireEvent.click(screen.getAllByText('상세 정보')[0])
    expect(await screen.findByText(/의심되는 거래 보고대상 금융거래등의 판단 등/, { selector: 'pre' })).toBeTruthy()
    expect(screen.getByText(/FTRA_Rep-제4조-1/)).toBeTruthy()
  })

  it('해외 참고 자료는 직접 쓴 요약과 참고 링크를 보인다(자리 글자 없음)', () => {
    panel()
    expect(screen.queryByText('요약 · 참고 링크')).toBeNull()
    expect(screen.getByText(/의심 징후/, { selector: 'p' })).toBeTruthy()
    const link = screen.getByRole('link', { name: /원문 보기/ })
    expect(link.getAttribute('href')).toBe('https://bsaaml.ffiec.gov/manual/Appendices/07')
    expect(link.getAttribute('rel')).toContain('noopener')
  })

  it('해외 자료에 볼 곳(절 이름 · PDF 원문 쪽수)을 보인다', () => {
    panel()
    expect(screen.getByText(/볼 곳: 부록 F · 보고·기록 회피 및 자금이체 항목 \(PDF로 내려받은 원문 2쪽, 2026-12-09 기준\)/)).toBeTruthy()
  })

  it('해외 인용만 있어도 「상세 정보」가 떠서 출처 ID가 보인다', () => {
    const foreignOnly: FilteredAssistView = { ...filtered, visibleCitations: [{ doc_id: 'FFIEC_APPX_F', purpose: '해외 의심 징후 예시' }] }
    render(
      <AssistPanel response={response} filtered={foreignOnly} facts={facts} showErrorDetails={false}
        onToggleErrors={() => undefined} onRetry={() => undefined} sourceLabel="저장본" />,
    )
    expect(screen.getByText('표시할 국내 법령 인용이 없습니다.')).toBeTruthy()
    const summaries = screen.getAllByText('상세 정보')
    expect(summaries).toHaveLength(1)
    expect(summaries[0].closest('details')?.textContent).toContain('출처 ID FFIEC_APPX_F')
  })

  it('검토 기준별 해외 참고 위치를 링크 · 쪽수와 함께 보이고, 수치는 팀 기준이라고 밝힌다', () => {
    panel()
    const box = screen.getByText('검토 기준별 해외 참고 위치').closest('details')!
    const items = box.querySelectorAll('li')
    expect(items).toHaveLength(4)
    expect(items[0].textContent).toBe('FFIEC 부록 F PDF 원문 2쪽 — ② 입금 후 송금 · ⑤ 여러 계좌에서 모임')
    expect(items[3].textContent).toBe('FATF 전문 자금세탁 본문 18 · 26쪽(PDF 20 · 28쪽) — ③ 연쇄 이동 · ⑤ 여러 계좌에서 모임')
    box.querySelectorAll('a').forEach((a) => expect(a.getAttribute('rel')).toContain('noopener'))
    expect(box.textContent).toContain('이 서비스가 정한 값')
  })
})
