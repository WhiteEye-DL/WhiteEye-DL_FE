import { describe, expect, it } from 'vitest'
import type { BeReport, BeReviewAssist } from '../src/api'
import { toAssistView, toReportDraft } from '../src/features/live/liveReport'

const assist: BeReviewAssist = {
  status: 'blocked',
  mode: 'template',
  kb_version: null,
  as_of: '2022-09-07T23:59:59',
  generated_at: '2026-12-12T13:00:00',
  ai_assist: {
    case_id: 'C-20220907-100',
    facts: [{ text: '거래 TX100은 ACH로 보낸 거래입니다.', refs: ['tx:100.payment_format'] }],
    inferences: [],
    criteria: [],
    citations: [],
    missing_info: ['거래 목적은 데이터에 없음'],
    additional_checks: [],
    ai_recommendation: 'recommend_investigation',
    generator: { mode: 'template', model: null, prompt_version: 'template-v1', kb_version: null },
  },
  validation: { ok: false, issues: [{ code: 'NO_CITATION', where: 'citations', message: '인용 근거 없음', severity: 'warning' }] },
  sentences: [
    { where: 'facts[0]', text: '거래 TX100은 ACH로 보낸 거래입니다.', status: 'ok', codes: [] },
    { where: 'facts[1]', codes: ['AMOUNT_MISMATCH'] },
  ],
  facts_replaced_by_template: false,
}

describe('toAssistView', () => {
  it('BE가 숨긴 문장은 원문 없이 오류 목록에만 남긴다', () => {
    const view = toAssistView(assist)
    expect(view.response.status).toBe('blocked')
    expect(view.filtered?.visibleFacts).toHaveLength(1)
    expect(view.filtered?.hiddenErrors).toEqual([
      expect.objectContaining({ where: 'facts[1]', code: 'AMOUNT_MISMATCH', severity: 'error' }),
    ])
    expect(view.filtered?.warnings.map((w) => w.code)).toEqual(['NO_CITATION'])
    expect(view.response.ai_assist?.generator.model).toBe('template')
  })

  it('생성 결과가 없으면 실패로 보여 주고 이유를 하나 넣는다', () => {
    const view = toAssistView({ ...assist, status: 'failed', ai_assist: null, validation: null, sentences: [] })
    expect(view.response.status).toBe('failed')
    expect(view.filtered).toBeNull()
    expect(view.response.validation.issues[0].severity).toBe('error')
  })
})

const report: BeReport = {
  report_id: 'R-C-20220907-100', case_id: 'C-20220907-100', tx_id: '100', version: 2, previous_version: 1,
  status: 'revised', created_at: '2026-12-12T13:05:00', as_of: '2022-09-07T23:59:59',
  author: '담당자B', reviewer: null,
  sections: {
    '1_institution': { name: '모의 보고기관 (시연용)' },
    '2_date_place': { tx_time: '2022-09-07T13:05:00', day: '2022-09-07', channel: 'ACH' },
    '3_counterparty': { sender: '1:A', receiver: '2:B' },
    '4_transaction': { amount_paid: 1000, payment_currency: 'US Dollar', amount_received: 1000, receiving_currency: 'US Dollar', amount_usd: 1000.004, payment_format: 'ACH' },
    '5_suspicion_basis': {
      criteria: [{ id: 1, name: '분산 송금', values: { n_receivers: 3 }, evidence_tx_ids: ['60', '61'] }],
      model_score: 3.2, rank_in_day: 7, model_run_id: 'm1',
      reviewer_opinion: { opinion: 'priority_report', reason: '나눠 보냄', created_at: '2026-12-12T13:00:00', by: null },
      narrative: '생성 서술', reviewer_narrative: '담당자가 보탠 서술',
    },
    '6_analysis_notes': {
      related: [{ tx_id: '90', hop: 1, relation: '받은 계좌가 다시 보낸 돈', after_target: true }],
      unknowns: ['고객 정보는 데이터에 없음'], notes: '',
    },
  },
  citations: [], validation: { ok: true, issues: [] },
  disclaimer: '모의 보고서입니다.', validation_state: 'needs_revalidation', edit_reason: '서술 보탬',
}

describe('toReportDraft', () => {
  it('생성 서술과 담당자 서술을 나눠 담고, 의견 작성자가 없으면 미기재로 적는다', () => {
    const draft = toReportDraft(report)
    expect(draft.reviewer_narrative).toBe('담당자가 보탠 서술')
    expect(draft.sections['5_suspicion_basis'].narrative).toContain('생성 서술')
    expect(draft.sections['5_suspicion_basis'].narrative).toContain('담당자 서술: 담당자가 보탠 서술')
    expect(draft.sections['5_suspicion_basis'].reviewer_opinion).toMatchObject({ label: '우선 보고 검토', by: '작성자 미기재' })
    expect(draft.sections['4_transaction'].amount_usd).toBe(1000)
    expect(draft.sections['6_analysis_notes'].related_summary[0]).toContain('근거로 안 씀')
    expect(draft.sections['6_analysis_notes'].missing_info).toEqual(['고객 정보는 데이터에 없음'])
    expect(draft.edit_reason).toBe('서술 보탬')
  })
})
