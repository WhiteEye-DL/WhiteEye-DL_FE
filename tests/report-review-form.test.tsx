// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { buildReportDraftV1, caseFactsFor, EXAMPLE_REVIEW_OPINION_TX100, filterValidatedAssist } from '../src/data/reviewReports'
import { DAYS } from '../src/data/sample'
import { createInitialDraft } from '../src/store/reports'
import { ReportPage } from '../src/features/report/ReportPage'

afterEach(cleanup)

it('검토 완료가 수정한 서술을 버리지 않도록 먼저 수정본 저장을 안내한다', () => {
  const day = DAYS[0]
  const entry = day.cases[0]
  const facts = caseFactsFor(day.key, entry)
  const validation = { ok: true, issues: [] }
  const assist = EXAMPLE_REVIEW_OPINION_TX100
  const draft = buildReportDraftV1({
    facts, assist, validation, filtered: filterValidatedAssist(facts, assist, validation),
    review: {
      caseId: facts.case_id, opinion: 'investigate', reason: '검토 의견', by: '작성자A',
      savedAt: '2022-09-08T01:00:00',
    },
  })
  expect(createInitialDraft(draft).ok).toBe(true)
  render(<ReportPage focusCaseId={entry.case_id} onBackToDesk={() => {}} />)

  const editor = screen.getByRole('textbox', { name: /의심 근거 서술 보완/ }) as HTMLTextAreaElement
  const form = editor.closest('form')!
  const status = within(form).getByRole('combobox')
  const save = within(form).getByRole('button', { name: /새 버전으로 보존 저장/ }) as HTMLButtonElement
  // 기본은 「수정본」이고 검토자 · 수정자 칸은 비어 있다(검토하지 않은 사람이 검토 완료자로 남지 않게)
  expect((status as HTMLSelectElement).value).toBe('revised')
  expect((within(form).getByPlaceholderText('담당자 이름') as HTMLInputElement).value).toBe('')
  expect(editor.readOnly).toBe(false)
  fireEvent.change(editor, { target: { value: '담당자가 편집한 서술' } })
  fireEvent.change(status, { target: { value: 'reviewed' } })
  expect(editor.readOnly).toBe(true)
  expect(save.disabled).toBe(true)
  expect(screen.getByText('변경한 서술은 수정본으로 먼저 저장해 주세요.')).toBeTruthy()

  fireEvent.change(status, { target: { value: 'revised' } })
  expect(editor.value).toBe('담당자가 편집한 서술')
  expect(save.disabled).toBe(false)
})
