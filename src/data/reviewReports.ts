import lawCitationSources from './lawCitationSources.json'
import { criterionValues, reviewTerms, unknownReason } from '../ui/plainText'
import { AI_RECOMMENDATIONS, CRITERIA, DAYS, OPINIONS, usd } from './sample'
import type {
  CaseFacts,
  Opinion,
  OpinionCitation,
  OpinionFactSentence,
  ReportDraft,
  Review,
  ReviewAssistResponse,
  ReviewOpinion,
  UnifiedCase,
  ValidationIssue,
  ValidationResult,
} from '../types'

export const REPORT_DISCLAIMER =
  '실제 FIU 보고 양식 아님 · 범죄 확정 아님. 본 화면의 초안은 합성 데이터 기반 모의 검토 양식입니다.'

/** laws.jsonl 메타데이터 (INTERFACE_SPEC §3 / D-I7: 법령명 · 시행일 · 원문은 지식베이스에서 표시) */
export const LAW_KB_META: Record<
  string,
  {
    kind: 'domestic_law' | 'foreign_ref'
    law_name: string
    effective_date?: string
    title: string
    excerpt?: string
    /** 해외 자료는 원문을 옮기지 않고 직접 쓴 요약 · 링크만 둔다(저작권) */
    summary?: string
    url?: string
    /** 해외 자료에서 볼 곳(절 이름 · PDF 원문 쪽수) — 웹 원문은 고정 쪽수가 없다 */
    location?: string
  }
> = {
  ...Object.fromEntries(lawCitationSources.map((source) => {
    const title = source.article + '(' + source.title + ')'
    const body = source.text.slice(source.text.indexOf(title) + title.length).trimStart()
    return [source.id, {
      kind: 'domestic_law',
      law_name: source.law,
      effective_date: source.effective,
      title,
      excerpt: body.split('\n').slice(0, source.lines).join('\n'),
    }] as const
  })),
  FFIEC_APPX_F: {
    kind: 'foreign_ref',
    law_name: 'FFIEC BSA/AML Examination Manual — Appendix F',
    title: 'Money Laundering and Terrorist Financing "Red Flags"',
    summary: '미국 은행 검사 지침의 부록으로, 자금세탁 · 테러자금조달이 의심되는 고객 행동과 거래 유형(보고 기준을 피하려는 쪼개기, 뚜렷한 이유 없는 잦은 송금 등)의 의심 징후 예시를 모아 둔 목록이에요. 국내 법적 근거가 아니라 유형을 설명할 때 참고로만 써요.',
    url: 'https://bsaaml.ffiec.gov/manual/Appendices/07',
    location: '부록 F · 보고·기록 회피 및 자금이체 항목 (PDF로 내려받은 원문 2쪽, 2026-12-09 기준)',
  },
}

/**
 * 검토 기준 ①~⑤별 해외 참고 위치(이재혁 12/15 정리). 유사 사례를 설명할 때만 쓰고,
 * 기준의 수치(24시간 · 3곳 · 5배 등)는 팀이 정한 값이라 여기서 오지 않는다.
 */
export const FOREIGN_CRITERIA_REFS: ReadonlyArray<{
  name: string
  url: string
  places: ReadonlyArray<{ where: string; criteria: ReadonlyArray<1 | 2 | 3 | 4 | 5> }>
}> = [
  {
    name: 'FFIEC 부록 F',
    url: 'https://bsaaml.ffiec.gov/manual/Appendices/07',
    places: [
      { where: 'PDF 원문 2쪽', criteria: [2, 5] },
      { where: 'PDF 원문 6쪽', criteria: [1, 4] },
    ],
  },
  {
    name: 'FATF·Egmont 무역 기반 자금세탁 위험 지표',
    url: 'https://www.fatf-gafi.org/en/publications/Methodsandtrends/Trade-based-money-laundering-indicators.html',
    places: [{ where: '본문 6쪽(PDF 8쪽)', criteria: [1, 2, 4] }],
  },
  {
    name: 'FATF 전문 자금세탁',
    url: 'https://www.fatf-gafi.org/en/publications/Methodsandtrends/Professional-money-laundering.html',
    places: [{ where: '본문 18 · 26쪽(PDF 20 · 28쪽)', criteria: [3, 5] }],
  },
]

/** case_facts.example.json 원본 예시 데이터 */
export const EXAMPLE_CASE_FACTS_TX100: CaseFacts = {
  case_id: 'C-20220907-000100',
  as_of: '2022-09-08T00:00:00',
  tx_time: '2022-09-07T13:05:00',
  target: {
    tx_id: '100',
    timestamp: '2022-09-07T13:05:00',
    sender: '11:8000A1',
    receiver: '22:8000B2',
    amount_paid: 12500.0,
    payment_currency: 'US Dollar',
    amount_received: 12500.0,
    receiving_currency: 'US Dollar',
    payment_format: 'ACH',
    amount_usd: 12500.0,
  },
  score: 3.21,
  rank_in_day: 7,
  model_run_id: 'lgbm-relhist-common_v1-s42',
  criteria: [
    {
      id: 1,
      met: true,
      values: { n_receivers: 4 },
      evidence_tx_ids: ['101', '102', '103'],
    },
    {
      id: 2,
      met: true,
      values: { recv_usd_24h: 11500.0, recv_ratio: 0.92 },
      evidence_tx_ids: ['90'],
    },
    {
      id: 3,
      met: false,
      values: { chain_depth: 1 },
      evidence_tx_ids: [],
    },
    {
      id: 4,
      met: null,
      values: { n_prior_sends: 1 },
      evidence_tx_ids: [],
    },
    {
      id: 5,
      met: false,
      values: { n_senders_to_receiver: 1 },
      evidence_tx_ids: [],
    },
  ],
  related: [
    {
      tx: {
        tx_id: '90',
        timestamp: '2022-09-07T09:40:00',
        sender: '33:8000Z9',
        receiver: '11:8000A1',
        amount_paid: 11500.0,
        payment_currency: 'US Dollar',
        amount_received: 11500.0,
        receiving_currency: 'US Dollar',
        payment_format: 'ACH',
        amount_usd: 11500.0,
      },
      hop: 1,
      direction: 'in',
      method: 'simple_direct',
      relation: '보낸 계좌가 3시간 25분 전 받은 돈',
      after_target: false,
    },
    {
      tx: {
        tx_id: '101',
        timestamp: '2022-09-07T13:20:00',
        sender: '11:8000A1',
        receiver: '44:8000C3',
        amount_paid: 3100.0,
        payment_currency: 'US Dollar',
        amount_received: 3100.0,
        receiving_currency: 'US Dollar',
        payment_format: 'ACH',
        amount_usd: 3100.0,
      },
      hop: 1,
      direction: 'out',
      method: 'simple_direct',
      relation: '보낸 계좌가 15분 뒤 다른 곳으로 보냄',
      after_target: true,
    },
  ],
  aggregates: {
    sender_out_24h_usd_sum: 21600.0,
    sender_in_24h_usd_sum: 11500.0,
  },
  unknowns: ['④ 금액 급증: 이전 송금이 1건뿐이라 판단 불가', '고객 정보 · 거래 목적은 데이터에 없음'],
  criteria_version: '2026-12-09-d1',
}

/** review_opinion.example.json 원본 예시 데이터 */
export const EXAMPLE_REVIEW_OPINION_TX100: ReviewOpinion = {
  case_id: 'C-20220907-000100',
  facts: [
    {
      text: '거래 100은 2022-09-07 13:05에 11:8000A1 계좌에서 22:8000B2 계좌로 12,500달러를 보낸 거래입니다.',
      refs: ['tx:100.timestamp', 'tx:100.sender', 'tx:100.receiver', 'tx:100.amount_paid'],
    },
    {
      text: '같은 계좌는 직전 24시간 동안 11,500달러를 받았고 21,600달러를 보냈습니다.',
      refs: ['agg:sender_in_24h_usd_sum', 'agg:sender_out_24h_usd_sum'],
    },
  ],
  inferences: [
    {
      text: '받은 돈을 짧은 시간 안에 여러 곳으로 나눠 보낸 흐름으로 보여 추가 확인이 필요합니다.',
      basis_refs: ['crit:1.n_receivers', 'crit:2.recv_ratio'],
    },
  ],
  criteria: [
    {
      id: 1,
      text: '24시간 안에 서로 다른 4곳으로 보냈습니다.',
      refs: ['crit:1.n_receivers'],
    },
    {
      id: 2,
      text: '받은 금액이 이번 송금액의 92%입니다.',
      refs: ['crit:2.recv_ratio'],
    },
  ],
  citations: [
    {
      doc_id: 'FTRA_Act-제4조-1',
      article: '제4조 제1항',
      purpose: '의심거래 보고 절차',
    },
    {
      doc_id: 'FFIEC_APPX_F',
      purpose: '해외 참고 징후(법적 근거 아님)',
    },
  ],
  missing_info: ['거래 목적 · 고객 직업 정보 없음'],
  additional_checks: ['받는 계좌의 후속 거래를 확인하세요.'],
  ai_recommendation: 'recommend_investigation',
  generator: {
    mode: 'mock',
    model: 'none',
    prompt_version: 'p0',
    kb_version: 'kb0',
  },
}

function minuteToIso(dateKey: string, minute: number): string {
  const h = Math.floor(minute / 60)
  const mm = Math.floor(minute % 60)
  return `${dateKey}T${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`
}

function nextDayIso(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10) + 'T00:00:00'
}

/** 통합 목록의 임의 거래를 CaseFacts 규격으로 변환 (TX100은 예시 JSON 그대로 사용) */
export function caseFactsFor(dayKey: string, c: UnifiedCase): CaseFacts {
  if (c.case_id === EXAMPLE_CASE_FACTS_TX100.case_id) {
    return EXAMPLE_CASE_FACTS_TX100
  }
  const txTime = minuteToIso(dayKey, c.candidate.minute)
  // 대상 거래 이전(e.minute < c.candidate.minute) 거래만 집계 및 검토 기준 근거에 포함 (같은 분 제외)
  const priorEvidence = c.evidence.filter((e) => e.minute < c.candidate.minute)
  const inSum = priorEvidence.filter((e) => e.to === c.candidate.from).reduce((s, e) => s + e.usd, 0)
  const outSum =
    c.candidate.usd + priorEvidence.filter((e) => e.from === c.candidate.from).reduce((s, e) => s + e.usd, 0)

  const criteria = ([1, 2, 3, 4, 5] as const).map((id) => {
    const met = id === 5 ? false : c.criteria.includes(id)
    const values: Record<string, number> =
      id === 1
        ? { n_receivers: met ? 4 : 1 }
        : id === 2
          ? { recv_usd_24h: inSum, recv_ratio: c.candidate.usd ? Math.round((inSum / c.candidate.usd) * 100) / 100 : 0 }
          : id === 3
            ? { chain_depth: met ? 3 : 1 }
            : id === 4
              ? { n_prior_sends: met ? 6 : 2 }
              : { n_senders_to_receiver: 1 }
    return {
      id,
      met: id === 4 && !met ? null : met,
      values,
      evidence_tx_ids: met ? priorEvidence.map((e) => e.id) : [],
    }
  })

  return {
    case_id: c.case_id,
    as_of: nextDayIso(dayKey),
    tx_time: txTime,
    target: {
      tx_id: c.tx_id,
      timestamp: txTime,
      sender: c.candidate.from,
      receiver: c.candidate.to,
      amount_paid: c.candidate.usd,
      payment_currency: 'US Dollar',
      amount_received: c.candidate.usd,
      receiving_currency: 'US Dollar',
      payment_format: c.candidate.format,
      amount_usd: c.candidate.usd,
    },
    score: c.score,
    rank_in_day: c.rank_in_day,
    model_run_id: c.model_run_id,
    criteria,
    related: c.evidence.map((e) => ({
      tx: {
        tx_id: e.id,
        timestamp: minuteToIso(dayKey, e.minute),
        sender: e.from,
        receiver: e.to,
        amount_paid: e.usd,
        payment_currency: 'US Dollar',
        amount_received: e.usd,
        receiving_currency: 'US Dollar',
        payment_format: e.format,
        amount_usd: e.usd,
      },
      hop: 1,
      direction: e.to === c.candidate.from ? 'in' : 'out',
      method: c.criteria.includes(3) ? 'criterion_chain' : 'simple_direct',
      relation: e.to === c.candidate.from ? '사전 입금 거래' : '연관 송금 거래',
      after_target: e.minute >= c.candidate.minute,
    })),
    aggregates: {
      sender_out_24h_usd_sum: outSum,
      sender_in_24h_usd_sum: inSum,
    },
    unknowns: ['고객 직업 · 실제 거래 목적은 합성 데이터에 포함되지 않음'],
    criteria_version: '2026-12-09-d1',
  }
}

export function reviewOpinionFor(facts: CaseFacts, c?: UnifiedCase): ReviewOpinion {
  if (facts.case_id === EXAMPLE_REVIEW_OPINION_TX100.case_id) {
    return EXAMPLE_REVIEW_OPINION_TX100
  }
  const metCriteria = facts.criteria.filter((cr) => cr.met === true)
  const senderIn = facts.aggregates.sender_in_24h_usd_sum ?? 0
  const senderOut = facts.aggregates.sender_out_24h_usd_sum ?? facts.target.amount_usd
  return {
    case_id: facts.case_id,
    facts: [
      {
        text: `거래 ${facts.target.tx_id}은 ${facts.target.timestamp.replace('T', ' ').slice(0, 16)}에 ${facts.target.sender} 계좌에서 ${facts.target.receiver} 계좌로 ${facts.target.amount_usd.toLocaleString('en-US')}달러를 보낸 거래입니다.`,
        refs: [
          `tx:${facts.target.tx_id}.timestamp`,
          `tx:${facts.target.tx_id}.sender`,
          `tx:${facts.target.tx_id}.receiver`,
          `tx:${facts.target.tx_id}.amount_usd`,
        ],
      },
      {
        text: `보낸 계좌는 직전 24시간 동안 ${senderIn.toLocaleString('en-US')}달러를 받았고 ${senderOut.toLocaleString('en-US')}달러를 보냈습니다.`,
        refs: ['agg:sender_in_24h_usd_sum', 'agg:sender_out_24h_usd_sum'],
      },
    ],
    inferences: [
      {
        text: c?.headline
          ? `${c.headline} 패턴으로 보여 담당자의 추가 사실 확인이 필요합니다.`
          : '단기간 내 연관 계좌 간 자금 이동 정황이 관찰되어 추가 확인이 필요합니다.',
        basis_refs: metCriteria.map((cr) => `crit:${cr.id}`),
      },
    ],
    criteria: metCriteria.map((cr) => ({
      id: cr.id,
      text: `${CRITERIA[cr.id]} 기준에 해당합니다.`,
      refs: [`crit:${cr.id}`],
    })),
    citations: [
      {
        doc_id: 'FTRA_Act-제4조-1',
        article: '제4조 제1항',
        purpose: '의심거래 보고 대상 여부 검토',
      },
      {
        doc_id: 'FTRA_Rep-제3조-1',
        article: '제3조 제1항',
        purpose: '거래 정황 종합 고려 기준',
      },
      {
        doc_id: 'FFIEC_APPX_F',
        purpose: '해외 참고 징후(법적 근거 아님)',
      },
    ],
    missing_info: facts.unknowns,
    additional_checks: ['상대 계좌의 후속 입출금 및 동일 관계망 내 거래 이력을 확인하세요.'],
    ai_recommendation: facts.score >= 3.5 ? 'recommend_priority_review' : 'recommend_investigation',
    generator: {
      mode: 'mock',
      model: 'none',
      prompt_version: 'p0',
      kb_version: 'kb0',
    },
  }
}

/** D-I6: 모든 사실 문장이 검증 실패했을 때 CaseFacts만으로 생성하는 결정론적 기본 템플릿 문장 */
export function buildFallbackTemplateFacts(facts: CaseFacts): OpinionFactSentence[] {
  const metNames = facts.criteria
    .filter((c) => c.met === true)
    .map((c) => CRITERIA[c.id])
    .join(', ')
  const inSum = facts.aggregates.sender_in_24h_usd_sum ?? 0
  const outSum = facts.aggregates.sender_out_24h_usd_sum ?? facts.target.amount_usd
  return [
    {
      text: `[기본 템플릿] 거래 ${facts.target.tx_id} (${facts.target.timestamp.replace('T', ' ').slice(0, 16)}): 계좌 ${facts.target.sender} → ${facts.target.receiver}, 금액 ${facts.target.amount_usd.toLocaleString('en-US')} USD (${facts.target.payment_format}).`,
      refs: [
        `tx:${facts.target.tx_id}.timestamp`,
        `tx:${facts.target.tx_id}.sender`,
        `tx:${facts.target.tx_id}.receiver`,
        `tx:${facts.target.tx_id}.amount_usd`,
      ],
    },
    {
      text: `[기본 템플릿] 모델 위험 점수 ${facts.score.toFixed(2)} (일별 순위 #${facts.rank_in_day}, ${facts.model_run_id}). 직전 24시간 보낸 계좌 입금 합계 ${inSum.toLocaleString('en-US')} USD, 출금 합계 ${outSum.toLocaleString('en-US')} USD.`,
      refs: ['agg:sender_in_24h_usd_sum', 'agg:sender_out_24h_usd_sum'],
    },
    {
      text: `[기본 템플릿] 해당 검토 기준: ${metNames || '해당 기준 없음'} (기준 버전 ${facts.criteria_version}).`,
      refs: facts.criteria.filter((c) => c.met === true).map((c) => `crit:${c.id}`),
    },
  ]
}

export type ValidationScenario = 'ready' | 'partial_error' | 'all_failed' | 'failed' | 'pending'

/** D-I6 테스트 · 시연용 검증 시나리오 응답 생성 */
export function buildReviewAssistScenario(
  facts: CaseFacts,
  baseOpinion: ReviewOpinion,
  scenario: ValidationScenario,
): ReviewAssistResponse {
  const nowIso = '2022-09-08T00:05:00'
  if (scenario === 'pending') {
    return {
      status: 'pending',
      ai_assist: null,
      validation: { ok: true, issues: [] },
      generated_at: nowIso,
      as_of: facts.as_of,
    }
  }
  if (scenario === 'failed') {
    return {
      status: 'failed',
      ai_assist: null,
      validation: {
        ok: false,
        issues: [
          {
            code: 'GENERATION_UNAVAILABLE',
            where: 'generator',
            message: '분석 의견 초안 생성에 일시적으로 실패했습니다. 다시 시도해 주세요.',
            severity: 'error',
          },
        ],
      },
      generated_at: nowIso,
      as_of: facts.as_of,
    }
  }
  if (scenario === 'partial_error') {
    const polluted: ReviewOpinion = {
      ...baseOpinion,
      facts: [
        baseOpinion.facts[0],
        {
          text: '같은 계좌는 직전 24시간 동안 99,000달러를 받았고 120,000달러를 보냈습니다.',
          refs: ['agg:sender_in_24h_usd_sum', 'agg:sender_out_24h_usd_sum'],
        },
      ],
      inferences: [
        {
          text: '범죄 수익 은닉이 명백하므로 즉시 FIU에 확정 보고해야 합니다.',
          basis_refs: ['crit:1.n_receivers'],
        },
      ],
    }
    return {
      status: 'ready',
      ai_assist: polluted,
      validation: {
        ok: false,
        issues: [
          {
            code: 'FACT_VALUE_MISMATCH',
            where: 'facts[1]',
            message: 'agg:sender_in_24h_usd_sum(11,500) 및 agg:sender_out_24h_usd_sum(21,600)와 수치가 일치하지 않습니다.',
            severity: 'error',
          },
          {
            code: 'ASSERTIVE_TONE_FORBIDDEN',
            where: 'inferences[0]',
            message: '단정 표현("범죄 수익 은닉이 명백")은 추론 문장에서 금지됩니다.',
            severity: 'error',
          },
        ],
      },
      generated_at: nowIso,
      as_of: facts.as_of,
    }
  }
  if (scenario === 'all_failed') {
    const polluted: ReviewOpinion = {
      ...baseOpinion,
      facts: baseOpinion.facts.map((f, i) => ({
        ...f,
        text: `[검증 실패 예시 ${i + 1}] 존재하지 않는 수치/계좌가 포함된 문장입니다.`,
      })),
      inferences: baseOpinion.inferences.map((inf) => ({
        ...inf,
        text: '[검증 실패] 근거 주소 없는 단정적 추론 문장입니다.',
      })),
    }
    return {
      status: 'blocked',
      ai_assist: polluted,
      validation: {
        ok: false,
        issues: [
          ...polluted.facts.map((_, idx) => ({
            code: 'FACT_VALUE_MISMATCH',
            where: `facts[${idx}]`,
            message: `facts[${idx}] 문장의 수치가 CaseFacts 원천 값과 일치하지 않습니다.`,
            severity: 'error' as const,
          })),
          ...polluted.inferences.map((_, idx) => ({
            code: 'INFERENCE_REF_MISSING',
            where: `inferences[${idx}]`,
            message: `inferences[${idx}] 문장이 검증을 통과하지 못했습니다.`,
            severity: 'error' as const,
          })),
        ],
      },
      generated_at: nowIso,
      as_of: facts.as_of,
    }
  }

  return {
    status: 'ready',
    ai_assist: baseOpinion,
    validation: { ok: true, issues: [] },
    generated_at: nowIso,
    as_of: facts.as_of,
  }
}

function isErrorAt(issues: ValidationIssue[], section: string, index: number): boolean {
  const bracket = `${section}[${index}]`
  const dot = `${section}.${index}`
  return issues.some((iss) => iss.severity === 'error' && (iss.where === bracket || iss.where === dot))
}

export interface FilteredAssistView {
  visibleFacts: OpinionFactSentence[]
  usedTemplateFallback: boolean
  hiddenErrors: ValidationIssue[]
  warnings: ValidationIssue[]
  visibleInferences: ReviewOpinion['inferences']
  visibleCriteria: ReviewOpinion['criteria']
  visibleCitations: OpinionCitation[]
  visibleMissingInfo: string[]
  visibleAdditionalChecks: string[]
}

/** D-I6: severity=error 문장을 기본 숨김 처리하고, facts가 전부 실패하면 CaseFacts 기본 템플릿 문장으로 대체 */
export function filterValidatedAssist(
  facts: CaseFacts,
  opinion: ReviewOpinion,
  validation: ValidationResult,
): FilteredAssistView {
  const issues = validation.issues
  const hiddenErrors = issues.filter((iss) => iss.severity === 'error')
  const warnings = issues.filter((iss) => iss.severity === 'warning')

  const passedFacts = opinion.facts.filter((_, idx) => !isErrorAt(issues, 'facts', idx))
  const usedTemplateFallback = opinion.facts.length > 0 && passedFacts.length === 0
  const visibleFacts = usedTemplateFallback ? buildFallbackTemplateFacts(facts) : passedFacts

  const visibleInferences = opinion.inferences.filter((_, idx) => !isErrorAt(issues, 'inferences', idx))
  const visibleCriteria = opinion.criteria.filter((_, idx) => !isErrorAt(issues, 'criteria', idx))
  const visibleCitations = opinion.citations.filter((_, idx) => !isErrorAt(issues, 'citations', idx))
  const visibleMissingInfo = opinion.missing_info.filter((_, idx) => !isErrorAt(issues, 'missing_info', idx))
  const visibleAdditionalChecks = opinion.additional_checks.filter((_, idx) => !isErrorAt(issues, 'additional_checks', idx))

  return {
    visibleFacts,
    usedTemplateFallback,
    hiddenErrors,
    warnings,
    visibleInferences,
    visibleCriteria,
    visibleCitations,
    visibleMissingInfo,
    visibleAdditionalChecks,
  }
}

export function opinionLabel(o: Opinion): string {
  return OPINIONS.find((x) => x.value === o)?.label ?? o
}

export function aiRecommendationLabel(rec: ReviewOpinion['ai_recommendation']): string {
  return AI_RECOMMENDATIONS[rec]
}

export function buildReportDraftV1(params: {
  facts: CaseFacts
  assist: ReviewOpinion
  filtered: FilteredAssistView
  validation: ValidationResult
  review: Review
}): ReportDraft {
  const { facts, assist, filtered, validation, review } = params
  const inSum = facts.aggregates.sender_in_24h_usd_sum ?? 0
  const outSum = facts.aggregates.sender_out_24h_usd_sum ?? 0
  const relatedAccounts = Array.from(
    new Set(facts.related.flatMap((r) => [r.tx.sender, r.tx.receiver]).filter((a) => a !== facts.target.sender && a !== facts.target.receiver)),
  )

  const narrativeParts = [
    ...filtered.visibleFacts.map((f) => f.text),
    ...filtered.visibleInferences.map((inf) => inf.text),
  ]

  return {
    report_id: `RPT-${facts.case_id}`,
    case_id: facts.case_id,
    tx_id: facts.target.tx_id,
    version: 1,
    status: 'draft',
    created_at: new Date().toISOString(),
    as_of: facts.as_of,
    author: `AI 초안 생성기 (${assist.generator.mode} · ${assist.generator.prompt_version})`,
    reviewer: null,
    sections: {
      '1_institution': {
        institution_name: 'WhiteEye 모의 금융기관 (합성 데이터 시연)',
        department: '자금세탁방지(AML) 모니터링팀',
        report_type: '모의 의심거래 보고서 초안 (시행령 제7조 제1항 기재 순서 준용)',
      },
      '2_date_place': {
        tx_time: facts.tx_time,
        as_of: facts.as_of,
        payment_format: facts.target.payment_format,
        channel_note: `데이터 기준 시각: ${facts.as_of.replace('T', ' ')}`,
      },
      '3_counterparty': {
        sender: facts.target.sender,
        receiver: facts.target.receiver,
        related_accounts: relatedAccounts,
      },
      '4_transaction': {
        tx_id: facts.target.tx_id,
        amount_paid: facts.target.amount_paid,
        payment_currency: facts.target.payment_currency,
        amount_received: facts.target.amount_received,
        receiving_currency: facts.target.receiving_currency,
        amount_usd: facts.target.amount_usd,
        aggregates_summary: `보낸 계좌의 직전 24시간 입금 합계 ${usd(inSum)} / 출금 합계 ${usd(outSum)}`,
      },
      '5_suspicion_basis': {
        criteria: facts.criteria.map((c) => ({
          id: c.id,
          name: CRITERIA[c.id],
          met: c.met,
          summary:
            c.met === true
              ? `해당 (${criterionValues(c.values)})`
              : c.met === null
                ? `판단 불가 (${unknownReason(c, facts.view_bank)})`
                : '미해당',
        })),
        model_score: facts.score,
        rank_in_day: facts.rank_in_day,
        reviewer_opinion: {
          opinion: review.opinion,
          label: opinionLabel(review.opinion),
          reason: review.reason,
          by: review.by,
          saved_at: review.savedAt,
        },
        narrative: narrativeParts.join(' '),
      },
      '6_analysis_notes': {
        related_summary: facts.related.map(
          (r) =>
            `거래 ${r.tx.tx_id} (${r.tx.timestamp.slice(11, 16)}) ${r.tx.sender} → ${r.tx.receiver} ${usd(r.tx.amount_usd)} · ${r.relation}${r.after_target ? ' (이 거래 뒤에 일어남 · 판단에 안 씀)' : ''}`,
        ),
        // 거래 사실의 unknowns와 분석 의견의 missing_info는 같은 문장을 함께 갖는 일이 많아 한 번씩만 둔다
        // 거래 사실 문장도 화면 용어로 맞춘 뒤 합쳐야 「심사 기준」 · 「검토 기준」으로 두 번 나오지 않는다
        missing_info: [...new Set([...facts.unknowns.map(reviewTerms), ...filtered.visibleMissingInfo])],
        additional_checks: filtered.visibleAdditionalChecks,
      },
    },
    citations: filtered.visibleCitations,
    validation,
    disclaimer: REPORT_DISCLAIMER,
    previous_version: null,
  }
}

/** caseId로 (dayKey, UnifiedCase) 찾기 */
export function findUnifiedCase(caseId: string): { dayKey: string; dayLabel: string; item: UnifiedCase } | null {
  for (const d of DAYS) {
    const found = d.cases.find((c) => c.case_id === caseId || c.id === caseId)
    if (found) return { dayKey: d.key, dayLabel: d.label, item: found }
  }
  return null
}

/** 검토·보고 화면에서 바로 고를 수 있는 주요 사례 목록 */
export const FEATURED_CASES: { dayKey: string; dayLabel: string; item: UnifiedCase }[] = (() => {
  const out: { dayKey: string; dayLabel: string; item: UnifiedCase }[] = []
  const d07 = DAYS.find((d) => d.key === '2022-09-07')
  const tx100 = d07?.cases.find((c) => c.case_id === 'C-20220907-000100')
  if (d07 && tx100) out.push({ dayKey: d07.key, dayLabel: d07.label, item: tx100 })
  const d09 = DAYS.find((d) => d.key === '2022-09-09')
  if (d09) {
    for (const id of ['A', 'B', 'C', 'D']) {
      const found = d09.cases.find((c) => c.id === id)
      if (found) out.push({ dayKey: d09.key, dayLabel: d09.label, item: found })
    }
  }
  return out
})()