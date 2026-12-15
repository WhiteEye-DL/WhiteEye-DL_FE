import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { Shell } from '../src/app/Shell'
import type { BeReport, BeReviewAssist } from '../src/api'
import { toAssistView, toReportDraft } from '../src/features/live/liveReport'
import { refLabels, reviewTerms } from '../src/ui/plainText'

describe('화면 용어: 심사 → 검토', () => {
  it('메뉴는 「검토·보고」로 보인다', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    await act(async () => root.render(<Shell screen="report" reviewDay="2022-09-07">본문</Shell>))
    const names = [...host.querySelectorAll('nav a')].map((a) => a.textContent)
    expect(names).toContain('검토·보고')
    expect(host.textContent).not.toContain('심사')
    await act(async () => root.unmount())
    host.remove()
  })

  it('규칙은 「검토 기준」, AI가 만든 글은 「분석 의견」으로 부른다', () => {
    expect(refLabels(['crit:1.n_receivers'])).toEqual(['검토 기준 ①'])
    expect(reviewTerms('해당 심사 기준: 분산 송금. 심사 의견을 만들 수 없습니다')).toBe('해당 검토 기준: 분산 송금. 분석 의견을 만들 수 없습니다')
    // 법령 문장처럼 다른 뜻으로 쓴 「심사」는 그대로 둔다
    expect(reviewTerms('해당하는지를 심사하기 위하여')).toBe('해당하는지를 심사하기 위하여')
  })
})

const assist: BeReviewAssist = {
  status: 'ready', mode: 'stored', kb_version: null, as_of: '2022-09-07T23:59:59', generated_at: '2026-12-14T13:00:00',
  ai_assist: {
    case_id: 'C-20220907-100',
    facts: [{ text: '심사 기준 ① 분산 송금에 해당합니다.', refs: ['crit:1.n_receivers'] }],
    inferences: [{ text: '해당하는 심사 기준이 있어 확인이 필요합니다.', basis_refs: ['crit:1'] }],
    criteria: [], citations: [],
    missing_info: ['같은 분 거래는 심사 기준에서 뺐음'],
    additional_checks: ['심사 기준 ④ 이력 확인'],
    ai_recommendation: 'recommend_investigation',
    generator: { mode: 'stored', model: null, prompt_version: 'p3-v4', kb_version: null },
  },
  validation: { ok: true, issues: [{ code: 'W', where: 'facts[0]', message: '심사 기준 표현 주의', severity: 'warning' }] },
  sentences: [], facts_replaced_by_template: false,
}

const report: BeReport = {
  report_id: 'R-1', case_id: 'C-20220907-100', tx_id: '100', version: 1, previous_version: null,
  status: 'draft', created_at: '2026-12-14T13:05:00', as_of: '2022-09-07T23:59:59', author: 'AI 초안 생성기', reviewer: null,
  sections: {
    '1_institution': { name: '모의 보고기관' },
    '2_date_place': { tx_time: '2022-09-07T13:05:00', day: '2022-09-07', channel: 'ACH' },
    '3_counterparty': { sender: '1:A', receiver: '2:B' },
    '4_transaction': { amount_paid: 1, payment_currency: 'US Dollar', amount_received: 1, receiving_currency: 'US Dollar', amount_usd: 1, payment_format: 'ACH' },
    '5_suspicion_basis': {
      criteria: [], model_score: 1, rank_in_day: 1, model_run_id: 'm1',
      reviewer_opinion: { opinion: 'investigate', reason: '심사 기준 ①을 직접 확인함', created_at: '2026-12-14T13:00:00', by: '담당자A' },
      narrative: '해당 심사 기준: 분산 송금.', reviewer_narrative: '심사 기준은 제가 다시 봤습니다.',
    },
    '6_analysis_notes': { related: [], unknowns: ['관련 거래 · 심사 기준은 이 은행이 관여한 거래만 셈'], notes: '심사 기준 메모' },
  },
  citations: [], validation: { ok: true, issues: [] }, disclaimer: '모의 보고서입니다.', edit_reason: '심사 기준 설명 보탬',
} as BeReport

describe('BE가 보낸 문장', () => {
  it('분석 의견은 보여 줄 때만 용어를 맞추고 받은 값은 바꾸지 않는다', () => {
    const before = structuredClone(assist)
    const { filtered, response } = toAssistView(assist)
    expect(filtered?.visibleFacts[0].text).toBe('검토 기준 ① 분산 송금에 해당합니다.')
    expect(filtered?.visibleInferences[0].text).toBe('해당하는 검토 기준이 있어 확인이 필요합니다.')
    expect(filtered?.visibleMissingInfo).toEqual(['같은 분 거래는 검토 기준에서 뺐음'])
    expect(filtered?.visibleAdditionalChecks).toEqual(['검토 기준 ④ 이력 확인'])
    expect(response.validation.issues[0].message).toBe('검토 기준 표현 주의')
    expect(assist).toEqual(before)
  })

  it('보고서는 생성한 문장만 바꾸고, 담당자가 쓴 글은 그대로 둔다', () => {
    const draft = toReportDraft(report)
    const basis = draft.sections['5_suspicion_basis']
    expect(basis.narrative).toBe('해당 검토 기준: 분산 송금.\n\n담당자 서술: 심사 기준은 제가 다시 봤습니다.')
    expect(draft.sections['6_analysis_notes'].missing_info).toEqual(['관련 거래 · 검토 기준은 이 은행이 관여한 거래만 셈'])
    expect(draft.reviewer_narrative).toBe('심사 기준은 제가 다시 봤습니다.')
    expect(basis.reviewer_opinion?.reason).toBe('심사 기준 ①을 직접 확인함')
    expect(draft.sections['6_analysis_notes'].reviewer_note).toBe('심사 기준 메모')
    expect(draft.edit_reason).toBe('심사 기준 설명 보탬')
  })
})

describe('FE #50 사후 확인 (대천 리뷰)', () => {
  it('보고서 미리보기에서 같은 문장이 「심사 기준」 · 「검토 기준」으로 두 번 나오지 않는다', async () => {
    const { buildReportDraftV1, filterValidatedAssist, EXAMPLE_CASE_FACTS_TX100, EXAMPLE_REVIEW_OPINION_TX100 } = await import('../src/data/reviewReports')
    const raw = '같은 분 거래는 심사 기준에서 뺐음'
    const facts = { ...EXAMPLE_CASE_FACTS_TX100, unknowns: [raw] }
    // 실제 BE 분석 의견은 toAssistView를 거쳐 이미 「검토 기준」으로 바뀐 채 들어온다
    const assist = { ...EXAMPLE_REVIEW_OPINION_TX100, missing_info: [reviewTerms(raw)] }
    const validation = { ok: true, issues: [] }
    const draft = buildReportDraftV1({
      facts, assist, validation,
      filtered: filterValidatedAssist(facts, assist, validation),
      review: { caseId: facts.case_id, opinion: 'investigate', reason: '확인', by: '작성자A', savedAt: '2022-09-08T01:00:00' },
    })
    expect(draft.sections['6_analysis_notes'].missing_info).toEqual(['같은 분 거래는 검토 기준에서 뺐음'])
  })

  it('생성 서술 끝에 붙은 담당자 사유는 원문 그대로 둔다', () => {
    const withReason = structuredClone(report)
    withReason.sections['5_suspicion_basis'].narrative = '해당 심사 기준: 분산 송금. 담당자 의견: 추가 조사 — 심사 기준 ①을 직접 확인함'
    withReason.sections['5_suspicion_basis'].reviewer_narrative = ''
    expect(toReportDraft(withReason).sections['5_suspicion_basis'].narrative)
      .toBe('해당 검토 기준: 분산 송금. 담당자 의견: 추가 조사 — 심사 기준 ①을 직접 확인함')
  })
})
