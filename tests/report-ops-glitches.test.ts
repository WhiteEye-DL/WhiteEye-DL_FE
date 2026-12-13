import { describe, expect, it } from 'vitest'
import { buildReportDraftV1, filterValidatedAssist } from '../src/data/reviewReports'
import { EXAMPLE_CASE_FACTS_TX100, EXAMPLE_REVIEW_OPINION_TX100 } from '../src/data/reviewReports'
import { throughputAxisMax } from '../src/features/ops/throughputAxis'

describe('보고서 초안 「데이터로 알 수 없는 것」', () => {
  it('거래 사실과 분석 의견에 같은 문장이 있으면 한 번만 넣는다', () => {
    const shared = '고객 정보 · 거래 목적 · 계좌 개설일은 데이터에 없음'
    const facts = { ...EXAMPLE_CASE_FACTS_TX100, unknowns: [shared, '사실에만 있는 문장'] }
    const assist = { ...EXAMPLE_REVIEW_OPINION_TX100, missing_info: [shared, '의견에만 있는 문장'] }
    const validation = { ok: true, issues: [] }
    const draft = buildReportDraftV1({
      facts,
      assist,
      validation,
      filtered: filterValidatedAssist(facts, assist, validation),
      review: { caseId: facts.case_id, opinion: 'investigate', reason: '확인', by: '작성자A', savedAt: '2022-09-08T01:00:00' },
    })
    const info = draft.sections['6_analysis_notes'].missing_info
    expect(info).toEqual([shared, '사실에만 있는 문장', '의견에만 있는 문장'])
  })
})

describe('운영 상태 초당 거래 수 눈금', () => {
  it('600 이하면 600, 넘으면 600 단위로 올리고 값 없음은 무시한다', () => {
    expect(throughputAxisMax([])).toBe(600)
    expect(throughputAxisMax([null, 120, 590])).toBe(600)
    expect(throughputAxisMax([300, 1500, null])).toBe(1800)
    expect(throughputAxisMax([3972])).toBe(4200)
  })
})
