import lawCitationSources from '../src/data/lawCitationSources.json'
import { describe, expect, it } from 'vitest'
import {
  EXAMPLE_CASE_FACTS_TX100,
  EXAMPLE_REVIEW_OPINION_TX100,
  LAW_KB_META,
  buildReportDraftV1,
  caseFactsFor,
  filterValidatedAssist,
} from '../src/data/reviewReports'
import { DAYS } from '../src/data/sample'
import { createInitialDraft, getVersions, saveNextReportVersion } from '../src/store/reports'
import { latest, record } from '../src/store/reviews'
import type { UnifiedCase } from '../src/types'

describe('이슈 #7 회귀 검증 (리뷰 피드백 반영)', () => {
  it('1. 4일치 데이터 전체에서 거래 ID(tx_id)와 사례 ID(case_id)가 중복되지 않는다', () => {
    const txIds = new Set<string>()
    const caseIds = new Set<string>()
    for (const day of DAYS) {
      for (const c of day.cases) {
        expect(txIds.has(c.tx_id)).toBe(false)
        expect(caseIds.has(c.case_id)).toBe(false)
        txIds.add(c.tx_id)
        caseIds.add(c.case_id)
      }
    }
  })

  it('2. 자정(00:00) KST 시각 변환 시 as_of 날짜가 하루 밀리지 않는다', () => {
    const d09 = DAYS.find((d) => d.key === '2022-09-09')!
    const facts = caseFactsFor('2022-09-09', d09.cases[0])
    expect(facts.as_of).toBe('2022-09-10T00:00:00')
  })

  it('3. 대상 거래 이후 또는 같은 분(>=)의 거래는 집계·근거에서 제외되고 after_target=true로 표시된다', () => {
    const sampleCase: UnifiedCase = {
      id: 'T-SAME-MIN',
      case_id: 'C-20220909-999999',
      tx_id: '999999',
      rank_in_day: 1,
      score: 4.1,
      model_run_id: 'test-run',
      name: '경계 테스트',
      headline: '같은 분 및 사후 거래 경계 테스트',
      criteria: [1, 2],
      cluster: 'TEST',
      rule_hits: [],
      candidate: {
        id: '999999',
        minute: 600, // 10:00
        from: 'AA:01',
        to: 'BB:02',
        usd: 10000,
        format: 'ACH',
      },
      evidence: [
        { id: '999997', minute: 590, from: 'CC:03', to: 'AA:01', usd: 4000, format: 'ACH' }, // 이전 (09:50)
        { id: '999998', minute: 600, from: 'DD:04', to: 'AA:01', usd: 5000, format: 'ACH' }, // 같은 분 (10:00)
        { id: '1000000', minute: 610, from: 'AA:01', to: 'EE:05', usd: 3000, format: 'ACH' }, // 이후 (10:10)
      ],
    }

    const facts = caseFactsFor('2022-09-09', sampleCase)
    // 직전 24시간 입금 합계에는 이전 거래(4,000)만 포함되고 같은 분(5,000)은 제외
    expect(facts.aggregates.sender_in_24h_usd_sum).toBe(4000)

    const relPrior = facts.related.find((r) => r.tx.tx_id === '999997')!
    const relSameMin = facts.related.find((r) => r.tx.tx_id === '999998')!
    const relAfter = facts.related.find((r) => r.tx.tx_id === '1000000')!

    expect(relPrior.after_target).toBe(false)
    expect(relSameMin.after_target).toBe(true)
    expect(relAfter.after_target).toBe(true)
  })

  it('4. 이전 버전 편집자·의견 작성자와 검토자가 동일하면 422 차단되고, reviewed 저장 시 직전 author는 보존되며 서술 수정은 반영된다', () => {
    const testCaseId = 'C-20220907-TEST-V4'
    const filtered = filterValidatedAssist(EXAMPLE_CASE_FACTS_TX100, EXAMPLE_REVIEW_OPINION_TX100, {
      ok: true,
      issues: [],
    })
    const v1 = buildReportDraftV1({
      facts: { ...EXAMPLE_CASE_FACTS_TX100, case_id: testCaseId },
      assist: EXAMPLE_REVIEW_OPINION_TX100,
      filtered,
      validation: { ok: true, issues: [] },
      review: {
        caseId: testCaseId,
        opinion: 'investigate',
        reason: '초기 의견',
        by: '담당자A',
        savedAt: '2022-09-08T01:00:00',
      },
    })

    expect(createInitialDraft(v1).ok).toBe(true)

    // v2: 담당자B가 수정본(revised) 저장
    const v2Res = saveNextReportVersion({
      caseId: testCaseId,
      reviewer: '담당자B',
      editor: '담당자B',
      status: 'revised',
      narrative: '담당자B가 보완한 의심 근거 본문',
      reviewerNote: '1차 보완',
      reviewerOpinion: v1.sections['5_suspicion_basis'].reviewer_opinion,
    })
    expect(v2Res.ok).toBe(true)

    // v3 시도 1: v2 편집자(담당자B)가 검토 완료(reviewed) 시도 -> 차단
    const blockedByEditor = saveNextReportVersion({
      caseId: testCaseId,
      reviewer: '담당자B',
      status: 'reviewed',
      narrative: '임의 변경 시도',
      reviewerNote: '검토 시도',
      reviewerOpinion: v1.sections['5_suspicion_basis'].reviewer_opinion,
    })
    expect(blockedByEditor.ok).toBe(false)

    // v3 시도 2: 의견 작성자(담당자A)가 검토 완료(reviewed) 시도 -> 차단
    const blockedByOpinionAuthor = saveNextReportVersion({
      caseId: testCaseId,
      reviewer: '담당자A',
      status: 'reviewed',
      narrative: '임의 변경 시도',
      reviewerNote: '검토 시도',
      reviewerOpinion: v1.sections['5_suspicion_basis'].reviewer_opinion,
    })
    expect(blockedByOpinionAuthor.ok).toBe(false)

    // v3 시도 3: 이번 저장의 의견 작성자(reviewerOpinion.by)가 검토자와 동일할 경우 -> 차단
    const blockedByNextOpinionAuthor = saveNextReportVersion({
      caseId: testCaseId,
      reviewer: '검토자C',
      status: 'reviewed',
      narrative: '임의 변경 시도',
      reviewerNote: '검토 시도',
      reviewerOpinion: {
        opinion: 'investigate',
        label: '추가 조사 필요',
        reason: '검토자 본인 의견 입력',
        by: '검토자C',
        saved_at: '2022-09-08T02:00:00',
      },
    })
    expect(blockedByNextOpinionAuthor.ok).toBe(false)

    // v3 시도 4: 제3자(검토자C)가 검토 완료(reviewed) 저장 -> 성공, v2의 author는 보존되고 수정된 narrative가 반영됨
    const v3Res = saveNextReportVersion({
      caseId: testCaseId,
      reviewer: '검토자C',
      status: 'reviewed',
      narrative: '검토 완료 시 다듬은 의심 근거 본문',
      reviewerNote: '최종 검토 승인',
      reviewerOpinion: v1.sections['5_suspicion_basis'].reviewer_opinion,
    })
    expect(v3Res.ok).toBe(true)
    if (v3Res.ok) {
      expect(v3Res.draft.author).toBe('담당자B')
      expect(v3Res.draft.reviewer).toBe('검토자C')
      expect(v3Res.draft.sections['5_suspicion_basis'].narrative).toBe('검토 완료 시 다듬은 의심 근거 본문')
    }
    expect(getVersions(testCaseId)).toHaveLength(3)
  })

  it('5. 법령 KB 메타데이터(시행일·제목·원문 발췌)가 laws.jsonl 원문 기준과 일치한다', () => {
    for (const source of lawCitationSources) {
      const citation = LAW_KB_META[source.id]
      expect(citation.effective_date).toBe(source.effective)
      expect(citation.title).toBe(source.article + '(' + source.title + ')')
      expect(citation.excerpt).toBeTruthy()
      expect(source.text).toContain(citation.excerpt)
    }
  })

  it('6. missing_info와 additional_checks의 severity=error 항목도 기본 숨김 처리된다', () => {
    const filtered = filterValidatedAssist(EXAMPLE_CASE_FACTS_TX100, EXAMPLE_REVIEW_OPINION_TX100, {
      ok: false,
      issues: [
        { code: 'ERR_M', where: 'missing_info[0]', message: '오류 항목', severity: 'error' },
        { code: 'ERR_A', where: 'additional_checks[0]', message: '오류 항목', severity: 'error' },
      ],
    })
    expect(filtered.visibleMissingInfo).toHaveLength(0)
    expect(filtered.visibleAdditionalChecks).toHaveLength(0)
  })

  it('7. 목록 밖 경보 케이스도 심사 의견 저장이 가능하다', () => {
    const mode = record('out:2022-09-07:r7-0', 'investigate', '목록 밖 경보 확인 필요', '담당자')
    const entry = latest('out:2022-09-07:r7-0')

    expect(mode).toBe('new')
    expect(entry?.caseId).toBe('out:2022-09-07:r7-0')
    expect(entry?.opinion).toBe('investigate')
  })
})