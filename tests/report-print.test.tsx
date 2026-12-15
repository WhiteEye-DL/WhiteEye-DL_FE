// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { buildReportDraftV1, caseFactsFor, EXAMPLE_REVIEW_OPINION_TX100, filterValidatedAssist } from '../src/data/reviewReports'
import { DAYS } from '../src/data/sample'
import { createInitialDraft } from '../src/store/reports'
import { ReportPage } from '../src/features/report/ReportPage'
import { ReportPrint } from '../src/features/report/ReportPrint'
import { rankScoreText } from '../src/ui/plainText'

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers() })

it('저장한 보고서 버전을 인쇄 창으로 열고(PDF 저장), 창을 닫으면 인쇄용 문서를 치운다', () => {
  vi.useFakeTimers()
  const print = vi.spyOn(window, 'print').mockImplementation(() => {})
  const day = DAYS[0]
  const entry = day.cases[0]
  const facts = caseFactsFor(day.key, entry)
  const validation = { ok: true, issues: [] }
  const assist = EXAMPLE_REVIEW_OPINION_TX100
  const draft = buildReportDraftV1({
    facts, assist, validation, filtered: filterValidatedAssist(facts, assist, validation),
    review: { caseId: facts.case_id, opinion: 'investigate', reason: '검토 의견', by: '작성자A', savedAt: '2022-09-08T01:00:00' },
  })
  expect(createInitialDraft(draft).ok).toBe(true)
  render(<ReportPage focusCaseId={entry.case_id} onBackToDesk={() => {}} />)
  const before = document.title

  fireEvent.click(screen.getByRole('button', { name: /PDF로 저장 \(v1\)/ }))
  act(() => { vi.runAllTimers() })

  expect(print).toHaveBeenCalledTimes(1)
  const doc = document.querySelector('[data-print-root]')!
  expect(doc.textContent).toContain('모의 의심거래 보고서')
  expect(doc.textContent).toContain('v1 · 초안')
  expect(doc.textContent).toContain('의심 근거 서술')
  expect(doc.querySelector('[aria-label="작성 · 검토 확인"]')).not.toBeNull()
  // 브라우저가 제안하는 파일 이름 = 문서 제목
  expect(document.title).toBe(`모의의심거래보고서_거래${draft.tx_id}_v1_초안`)

  act(() => { window.dispatchEvent(new Event('afterprint')) })
  expect(document.querySelector('[data-print-root]')).toBeNull()
  expect(document.title).toBe(before)
})

it('아직 만들지 않은 미리보기에는 PDF 저장 단추가 없다', () => {
  const day = DAYS[0]
  render(<ReportPage focusCaseId={day.cases[1].case_id} onBackToDesk={() => {}} />)
  expect(screen.queryByRole('button', { name: /PDF로 저장/ })).toBeNull()
})

it('순위 · 점수가 비어 온 보고서(BE)도 인쇄 문서가 멈추지 않고 「—」로 보인다', () => {
  vi.useFakeTimers()
  vi.spyOn(window, 'print').mockImplementation(() => {})
  const day = DAYS[0]
  const entry = day.cases[0]
  const facts = caseFactsFor(day.key, entry)
  const validation = { ok: true, issues: [] }
  const assist = EXAMPLE_REVIEW_OPINION_TX100
  const draft = buildReportDraftV1({
    facts, assist, validation, filtered: filterValidatedAssist(facts, assist, validation),
    review: { caseId: facts.case_id, opinion: 'investigate', reason: '검토 의견', by: '작성자A', savedAt: '2022-09-08T01:00:00' },
  })
  const basis = draft.sections['5_suspicion_basis']
  basis.model_score = null
  basis.rank_in_day = null
  render(<ReportPrint draft={draft} onDone={() => {}} />)
  act(() => { vi.runAllTimers() })
  const doc = document.querySelector('[data-print-root]')!
  expect(doc.textContent).toContain('그날 위험 순위— (위험 점수 —)')
})

it('rankScoreText는 숫자가 아니면 「—」', () => {
  expect(rankScoreText(3, 0.123456)).toEqual({ rank: '3위', score: '점수 0.12' })
  expect(rankScoreText(null, undefined, '위험 점수')).toEqual({ rank: '—', score: '위험 점수 —' })
  expect(rankScoreText(Number.NaN, null)).toEqual({ rank: '—', score: '점수 —' })
})
