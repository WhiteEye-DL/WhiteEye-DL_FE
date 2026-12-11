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

/** laws.jsonl 원본 조문 text 기준 (D-I7 원문 포함 여부 대조용) */
const LAWS_JSONL_RAW_TEXTS: Record<string, string> = {
  'FTRA_Act-제4조-1':
    '특정금융정보법 제4조(불법재산 등으로 의심되는 거래의 보고 등) \n① 금융회사등은 다음 각 호의 어느 하나에 해당하는 경우에는 대통령령으로 정하는 바에 따라 지체 없이 그 사실을 금융정보분석원장에게 보고하여야 한다.\n1. 금융거래등과 관련하여 수수(授受)한 재산이 불법재산이라고 의심되는 합당한 근거가 있는 경우\n2. 금융거래등의 상대방이 「금융실명거래 및 비밀보장에 관한 법률」 제3조제3항을 위반하여 불법적인 금융거래등을 하는 등 자금세탁행위나 공중협박자금조달행위를 하고 있다고 의심되는 합당한 근거가 있는 경우\n3. 「범죄수익은닉의 규제 및 처벌 등에 관한 법률」 제5조제1항 및 「공중 등 협박목적 및 대량살상무기확산을 위한 자금조달행위의 금지에 관한 법률」 제5조제2항에 따라 금융회사등의 종사자가 관할 수사기관에 신고한 경우\n② 삭제<2013. 8. 13.>\n③ 금융회사등은 제1항에 따라 보고를 할 때에는 그 의심되는 합당한 근거를 분명하게 밝혀야 한다.\n④ 삭제<2019. 1. 15.>\n⑤ 금융정보분석원장은 제1항에 따라 금융회사등으로부터 보고받은 사항을 분석할 때에는 보고받은 사항이 제1항의 요건에 해당하는지를 심사하기 위하여 필요한 경우에만 제5조의4제1항제1호에 따라 금융회사등이 보존하는 관련 자료를 열람하거나 복사할 수 있다.',
  'FTRA_Rep-제3조-1':
    '보고 및 감독규정 제3조(의심되는 거래의 보고시기) 법 제4조제1항 및 제4조의2제2항의 규정에 의한 보고를 함에 있어서 금융회사등은 자신이 취급하는 금융거래등에 대하여 법 제5조제1항제1호 및 영 제9조의 규정에 의하여 보고업무를 담당할 자로 임명된 자(이하 "보고책임자"라 한다)가 자체적으로 파악한 내용 또는 그 임직원으로부터 보고된 내용과 자체적으로 파악한 관련자료등을 종합적으로 검토한 후 법 제4조제1항 및 제4조의2제2항의 규정에 의하여 금융정보분석원장에게 보고하는 금융거래등(이하 "의심되는 거래 보고대상 금융거래등"이라 한다)으로 결정한 날로부터 3영업일 이내에 보고하여야 한다.',
  'AML_CFT-제82조-1':
    '자금세탁방지 업무규정 제82조(내부보고체제) ② 보고 여부 검토자 또는 보고책임자는 당해 의심거래의 보고서 작성자가 될 수 없다.',
}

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
    expect(LAW_KB_META['FTRA_Act-제4조-1'].effective_date).toBe('2026-10-02')
    expect(LAW_KB_META['FTRA_Act-제4조-1'].title).toBe('제4조(불법재산 등으로 의심되는 거래의 보고 등)')
    expect(LAWS_JSONL_RAW_TEXTS['FTRA_Act-제4조-1']).toContain(LAW_KB_META['FTRA_Act-제4조-1'].excerpt!)

    expect(LAW_KB_META['FTRA_Rep-제3조-1'].effective_date).toBe('2026-10-02')
    expect(LAW_KB_META['FTRA_Rep-제3조-1'].title).toBe('제3조(의심되는 거래의 보고시기)')
    expect(LAWS_JSONL_RAW_TEXTS['FTRA_Rep-제3조-1']).toContain(LAW_KB_META['FTRA_Rep-제3조-1'].excerpt!)

    expect(LAW_KB_META['AML_CFT-제82조-1'].effective_date).toBe('2026-01-22')
    expect(LAW_KB_META['AML_CFT-제82조-1'].title).toBe('제82조(내부보고체제)')
    expect(LAWS_JSONL_RAW_TEXTS['AML_CFT-제82조-1']).toContain(LAW_KB_META['AML_CFT-제82조-1'].excerpt!)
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