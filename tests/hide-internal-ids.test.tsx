// @vitest-environment jsdom

import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Row } from '../src/api'
import { queueToDay, resetFeedForTest } from '../src/features/live/dayFeed'
import ReviewDesk from '../src/views/ReviewDesk'
import { DAYS, hhmm } from '../src/data/sample'
import { EXAMPLE_CASE_FACTS_TX100 } from '../src/data/reviewReports'
import { TransactionPreview } from '../src/features/flow/TransactionPreview'
import { ModelCard } from '../src/features/live/ModelCard'
import { CaseFactsPanel } from '../src/features/report/CaseFactsPanel'
import { Glass } from '../src/ui/Glass'
import { caseDayLabel, dayTime } from '../src/ui/plainText'

afterEach(() => { cleanup(); resetFeedForTest(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

/** details가 닫혀 있을 때 사람 눈에 보이는 글자 — 닫힌 details 안은 summary만 */
function visibleText(root: HTMLElement): string {
  const copy = root.cloneNode(true) as HTMLElement
  copy.querySelectorAll('details:not([open])').forEach((details) => {
    ;[...details.children].forEach((child) => { if (child.tagName !== 'SUMMARY') child.remove() })
  })
  return copy.textContent ?? ''
}

describe('기본 화면에는 내부 식별자 대신 날짜 · 계좌를 먼저 보인다', () => {
  it('케이스 ID에서 날짜를 읽는다', () => {
    expect(caseDayLabel('C-20220907-003311421')).toBe('9월 7일')
    expect(dayTime('C-20220908-1', '01:46')).toBe('9월 8일 01:46')
    expect(dayTime('형식이 다름', '01:46')).toBe('01:46')
  })

  it('거래 흐름 상세 창은 날짜 · 시각을 보이고 케이스 ID는 보이지 않는다', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const entry = DAYS[0].cases[0]
    render(<TransactionPreview entry={entry} onClose={vi.fn()} onOpenReview={vi.fn()} />)
    const dialog = screen.getByRole('dialog')
    expect(screen.getByText('날짜 · 시각').nextElementSibling?.textContent).toBe(`${DAYS[0].label} ${hhmm(entry.candidate.minute)}`)
    expect(dialog.textContent).not.toContain(entry.case_id)
    expect(dialog.textContent).not.toContain(entry.model_run_id)
  })

  it('검토·보고 거래 사실은 날짜 · 시각과 계좌가 첫 두 줄이고, 케이스 ID는 보이지 않는다', () => {
    const facts = EXAMPLE_CASE_FACTS_TX100
    const { container } = render(<CaseFactsPanel facts={facts} />)
    const terms = [...container.querySelectorAll('dt')].map((dt) => dt.textContent)
    expect(terms.slice(0, 2)).toEqual(['날짜 · 시각', '계좌 흐름'])
    expect(screen.getByText('날짜 · 시각').nextElementSibling?.textContent).toMatch(/^\d+월 \d+일 \d{2}:\d{2}$/)
    expect(screen.getByText('거래 번호').nextElementSibling?.textContent).toBe(facts.target.tx_id)
    expect(visibleText(container)).not.toContain(facts.case_id)
  })

  it('검토·보고 거래 사실의 케이스 ID는 「상세 정보」를 펼치면 한 줄로 보인다(휴대폰 · 키보드)', () => {
    const facts = EXAMPLE_CASE_FACTS_TX100
    const { container } = render(<CaseFactsPanel facts={facts} />)
    const details = screen.getByText('상세 정보').closest('details')
    expect(details?.textContent).toContain(`기록 번호 ${facts.case_id}`)
    expect(details?.textContent).toContain(`검토 기준 버전 ${facts.criteria_version}`)
    expect(container.querySelector(`[title*="${facts.case_id}"]`)).toBeNull()
  })

  it('오늘 검토 상세의 케이스 ID · 모델 ID는 「상세 정보」 안에 있고, 마우스를 올리지 않아도 된다', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    Element.prototype.scrollIntoView = () => {} // jsdom에 없다
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ detail: '없음' }, { status: 404 })))
    const row: Row = {
      tx_id: '3663508', timestamp: '2022-09-07T20:27:00', sender: '70:100428978', receiver: '116:80E461190',
      amount_usd: 57298.84, payment_format: 'Cheque', score: 1.09, rank: 1, rule_hits: [], criteria: [1],
      cluster_id: null, review: null,
    }
    const day = queueToDay({
      day: '2022-09-07', k: 500, model_run_id: 'lgbm-test-s42', n_rule_hits: 0, n_rule_in_queue: 0, n_rule_outside: 0,
      n_clusters: 0, items: [row],
    })
    resetFeedForTest({ status: 'ready', source: 'api', days: [day], note: null })
    const { container } = render(<ReviewDesk dayKey={day.key} focusCase={null} onOpenReportReview={() => {}} />)
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
    const caseId = day.cases[0].case_id
    const why = container.querySelector('.why') as HTMLElement
    expect(why.querySelector('[title]')).toBeNull()
    expect(visibleText(why)).not.toContain(caseId)
    const details = [...container.querySelectorAll('details')].find((d) => d.querySelector('summary')?.textContent === '상세 정보')
    expect(details?.textContent).toContain(`기록 번호 ${caseId}`)
    expect(details?.textContent).toContain('점수를 낸 모델 lgbm-test-s42')
  })

  it('모델 카드가 없어도 모델 ID는 「상세 정보」를 펼쳐야 보인다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json([])))
    const { container } = render(<ModelCard modelRunId="lgbm-relhist-common_v1-s42" />)
    expect(await screen.findByText(/모델 카드가 없어요/)).toBeTruthy()
    expect(visibleText(container)).not.toContain('lgbm-relhist')
    expect(container.textContent).toContain('lgbm-relhist-common_v1-s42')
  })

  it('패널 출처는 쉬운 말로 보이고, 파일 · 지표 이름은 마우스를 올려야 보인다', () => {
    render(<Glass title="초당 거래 수" source="Prometheus 지표" sourceName="whiteeye_txn_published_total">본문</Glass>)
    const source = screen.getByText('Prometheus 지표')
    expect(source.getAttribute('title')).toBe('whiteeye_txn_published_total')
    expect(screen.queryByText('whiteeye_txn_published_total')).toBeNull()
  })
})
