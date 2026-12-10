import { describe, expect, it } from 'vitest'
import {
  LAW_KB_META,
  buildReportDraftV1,
  caseFactsFor,
  filterValidatedAssist,
  reviewOpinionFor,
} from '../src/data/reviewReports'
import { DAYS } from '../src/data/sample'
import { createInitialDraft, saveNextReportVersion } from '../src/store/reports'
import { latest, record } from '../src/store/reviews'
import type { UnifiedCase } from '../src/types'

describe('FE 이슈 #7 재현 및 회귀 테스트', () => {
  it('1. 모든 날짜의 케이스에서 case_id가 중복되지 않는다', () => {
    for (const day of DAYS) {
      const ids = day.cases.map((c) => c.case_id)
      const uniqueIds = new Set(ids)
      expect(uniqueIds.size).toBe(ids.length)
    }
  })

  it('2. caseFactsFor의 as_of가 거래일 다음 날 00:00:00으로 정확히 계산된다', () => {
    const day09 = DAYS.find((d) => d.key === '2022-09-09')!
    const targetCase = day09.cases[0]
    const facts = caseFactsFor(day09.key, targetCase)
    expect(facts.as_of).toBe('2022-09-10T00:00:00')
  })

  it('3. target 시각 이후(after_target) 거래는 심사 기준 근거 및 24시간 집계에서 제외된다', () => {
    const syntheticCase: UnifiedCase = {
      id: 'SYN-1',
      tx_id: '9999',
      case_id: 'C-20220909-009999',
      name: '테스트 거래',
      score: 3.5,
      model_run_id: 'test-model',
      criteria: [1, 2],
      cluster: 'G1',
      headline: '사후 거래 제외 검증용',
      candidate: { id: 'SYN-1', minute: 600, from: '1000', to: '2000', usd: 10000, format: '계좌 이체' },
      evidence: [
        { id: 'E-BEFORE', minute: 540, from: '3000', to: '1000', usd: 4000, format: '계좌 이체' },
        { id: 'E-AFTER', minute: 660, from: '4000', to: '1000', usd: 9000, format: '계좌 이체' },
      ],
      rule_hits: [],
      rank_in_day: 1,
    }

    const facts = caseFactsFor('2022-09-09', syntheticCase)
    expect(facts.aggregates.sender_in_24h_usd_sum).toBe(4000)
    const crit1 = facts.criteria.find((c) => c.id === 1)!
    expect(crit1.evidence_tx_ids).toEqual(['E-BEFORE'])
    expect(crit1.evidence_tx_ids).not.toContain('E-AFTER')

    const afterRel = facts.related.find((r) => r.tx.tx_id === 'E-AFTER')!
    expect(afterRel.after_target).toBe(true)
  })

  it('4. 이전 버전 편집자 및 의견 작성자와 동일인은 검토 완료(reviewed)를 저장할 수 없다', () => {
    const day09 = DAYS.find((d) => d.key === '2022-09-09')!
    const c = day09.cases[0]
    const facts = caseFactsFor(day09.key, c)
    const opinion = reviewOpinionFor(facts, c)
    const filtered = filterValidatedAssist(facts, opinion, { ok: true, issues: [] })

    const v1 = buildReportDraftV1({
      facts,
      assist: opinion,
      filtered,
      validation: { ok: true, issues: [] },
      review: {
        caseId: facts.case_id,
        opinion: 'investigate',
        reason: '1차 검토 의견',
        by: '김성진',
        savedAt: new Date().toISOString(),
      },
    })

    const resV1 = createInitialDraft(v1)
    expect(resV1.ok).toBe(true)

    // v2 수정본 저장 (편집자: 홍길동)
    const resV2 = saveNextReportVersion({
      caseId: facts.case_id,
      reviewer: '홍길동',
      editor: '홍길동',
      status: 'revised',
      narrative: '수정된 서술',
      reviewerNote: '수정 메모',
      reviewerOpinion: v1.sections['5_suspicion_basis'].reviewer_opinion,
    })
    expect(resV2.ok).toBe(true)

    // v3 검토 완료 시 v2 편집자(홍길동) 또는 의견 작성자(김성진)와 동일하면 차단
    const sameAsEditor = saveNextReportVersion({
      caseId: facts.case_id,
      reviewer: '홍길동',
      status: 'reviewed',
      narrative: '검토 완료 시도',
      reviewerNote: '',
      reviewerOpinion: v1.sections['5_suspicion_basis'].reviewer_opinion,
    })
    expect(sameAsEditor.ok).toBe(false)

    const sameAsAuthor = saveNextReportVersion({
      caseId: facts.case_id,
      reviewer: '김성진',
      status: 'reviewed',
      narrative: '검토 완료 시도',
      reviewerNote: '',
      reviewerOpinion: v1.sections['5_suspicion_basis'].reviewer_opinion,
    })
    expect(sameAsAuthor.ok).toBe(false)

    // 제3자(이성진)는 정상 승인하며, v3의 author와 narrative는 직전 버전(홍길동)의 값을 보존
    const validReview = saveNextReportVersion({
      caseId: facts.case_id,
      reviewer: '이성진',
      status: 'reviewed',
      narrative: '검토자가 임의로 덮어쓰려는 서술',
      reviewerNote: '승인',
      reviewerOpinion: v1.sections['5_suspicion_basis'].reviewer_opinion,
    })
    expect(validReview.ok).toBe(true)
    if (validReview.ok) {
      expect(validReview.draft.author).toBe('홍길동')
      expect(validReview.draft.reviewer).toBe('이성진')
      expect(validReview.draft.sections['5_suspicion_basis'].narrative).toBe('수정된 서술')
    }
  })

  it('5. 법령 메타데이터가 laws.jsonl 기준 제목·원문 발췌·시행일·문서ID와 일치한다', () => {
    expect(LAW_KB_META['FTRA_Rep-제3조-1']?.title).toBe('제3조(의심되는 거래의 보고시기)')
    expect(LAW_KB_META['FTRA_Rep-제3조-1']?.effective_date).toBe('2026-10-02')
    expect(LAW_KB_META['FTRA_Act-제4조-1']?.effective_date).toBe('2026-10-02')
    expect(LAW_KB_META['FTRA_Act-제4조-1']?.excerpt).toContain(
      '대통령령으로 정하는 바에 따라 지체 없이 그 사실을 금융정보분석원장에게 보고하여야 한다',
    )
    expect(LAW_KB_META['AML_CFT-제82조-1']).toBeDefined()
    expect(LAW_KB_META['AML_CFT-제82조-2']).toBeUndefined()
  })

  it('6. missing_info 및 additional_checks의 severity=error 문장이 숨김 처리된다', () => {
    const day09 = DAYS.find((d) => d.key === '2022-09-09')!
    const c = day09.cases[0]
    const facts = caseFactsFor(day09.key, c)
    const opinion = {
      ...reviewOpinionFor(facts, c),
      missing_info: ['정상 미확인 정보', '오류 미확인 정보'],
      additional_checks: ['오류 추가 확인', '정상 추가 확인'],
    }

    const filtered = filterValidatedAssist(facts, opinion, {
      ok: false,
      issues: [
        { code: 'ERR_MISSING', where: 'missing_info[1]', message: '오류', severity: 'error' },
        { code: 'ERR_CHECK', where: 'additional_checks[0]', message: '오류', severity: 'error' },
      ],
    })

    expect(filtered.visibleMissingInfo).toEqual(['정상 미확인 정보'])
    expect(filtered.visibleAdditionalChecks).toEqual(['정상 추가 확인'])
  })

  it('7. 목록 밖 규칙 경보 키로 담당자 의견을 저장하고 조회할 수 있다', () => {
    const key = 'out:2022-09-07:r7-0'
    const kind = record(key, 'exclude', '정상 거래 소명 확인됨', '김성진')
    expect(kind).toBe('new')
    const saved = latest(key)
    expect(saved?.opinion).toBe('exclude')
    expect(saved?.reason).toBe('정상 거래 소명 확인됨')
  })
})