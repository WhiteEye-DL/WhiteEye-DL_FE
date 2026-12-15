import { useCallback, useEffect, useState } from 'react'
import {
  ApiError, getReportVersions, getReviewAssist, getTxReport, postReport, postReviewAssist, putReport,
} from '../../api'
import type { BeReport, BeReviewAssist, ReportEditInput } from '../../api'
import { CRITERIA } from '../../data/sample'
import { criterionValues, formatLabel, reviewTerms } from '../../ui/plainText'

/** BE 생성 서술은 끝에 「담당자 의견: 결정 — 사유」를 붙인다. 사유는 담당자가 쓴 글이라 그 앞까지만 용어를 바꾼다. */
const REVIEWER_LINE = '담당자 의견: '
function generatedTerms(narrative: string): string {
  const at = narrative.lastIndexOf(REVIEWER_LINE)
  return at < 0 ? reviewTerms(narrative) : reviewTerms(narrative.slice(0, at)) + narrative.slice(at)
}
import type { FilteredAssistView } from '../../data/reviewReports'
import type { ReportDraft, ReviewAssistResponse, ReviewOpinion, ValidationIssue } from '../../types'

/* ── 분석 의견 초안 (GET 없으면 POST로 생성) ── */

const HIDDEN_MESSAGE = '검증을 통과하지 못해 숨긴 문장이에요.'

/** 분석 의견을 어떻게 만들었는지 화면에 쓰는 이름. 시연은 검증된 저장본(stored)이다. */
export function assistSourceLabel(mode: string | null | undefined): string | null {
  if (!mode) return null
  if (mode === 'stored') return '저장본'
  if (mode === 'template') return '기본 템플릿'
  return mode
}

/**
 * 인용을 국내 법령 / 해외 참고로 나눈다. 해외는 지식베이스 표에서 foreign_ref로 확인된 것만이다.
 * 화면 표에 없는 국내 조각(FTRA_ · AML_CFT …)이 해외 칸으로 가지 않게 나머지는 국내로 둔다.
 */
export function splitCitations<T extends { doc_id: string }>(
  citations: readonly T[],
  kindOf: (docId: string) => 'domestic_law' | 'foreign_ref' | undefined,
): { domestic: T[]; foreign: T[] } {
  const foreign = citations.filter((c) => kindOf(c.doc_id) === 'foreign_ref')
  return { domestic: citations.filter((c) => kindOf(c.doc_id) !== 'foreign_ref'), foreign }
}

/** BE 응답을 화면의 분석 의견 모양으로 바꾼다. BE가 이미 실패 문장을 뺐으므로 화면에서 다시 거르지 않는다. */
export function toAssistView(be: BeReviewAssist): { response: ReviewAssistResponse; filtered: FilteredAssistView | null } {
  const validation = {
    ok: be.validation?.ok ?? false,
    issues: (be.validation?.issues ?? []).map((issue) => ({ ...issue, message: reviewTerms(issue.message) })),
  }
  const ai = be.ai_assist
  const opinion: ReviewOpinion | null = ai
    ? {
        ...ai,
        generator: {
          mode: (ai.generator.mode as ReviewOpinion['generator']['mode']) ?? 'template',
          model: String(ai.generator.model ?? be.mode),
          prompt_version: String(ai.generator.prompt_version ?? be.mode),
          kb_version: String(ai.generator.kb_version ?? be.kb_version ?? '없음'),
        },
      }
    : null
  const response: ReviewAssistResponse = {
    status: be.status === 'failed' ? 'failed' : be.status,
    ai_assist: opinion,
    validation: be.status === 'failed' && validation.issues.length === 0
      ? { ok: false, issues: [{ code: 'GENERATION_FAILED', where: 'opinion', message: '분석 의견을 만들지 못했어요.', severity: 'error' }] }
      : validation,
    generated_at: be.generated_at,
    as_of: be.as_of,
  }
  if (!opinion) return { response, filtered: null }
  const hiddenErrors: ValidationIssue[] = be.sentences
    .filter((sentence) => sentence.text === undefined || sentence.status === 'blocked')
    .map((sentence) => ({ code: sentence.codes.join(', ') || 'BLOCKED', where: sentence.where, message: HIDDEN_MESSAGE, severity: 'error' }))
  return {
    response,
    filtered: {
      visibleFacts: opinion.facts.map((f) => ({ ...f, text: reviewTerms(f.text) })),
      usedTemplateFallback: be.facts_replaced_by_template,
      hiddenErrors,
      warnings: validation.issues.filter((issue) => issue.severity === 'warning'),
      visibleInferences: opinion.inferences.map((inf) => ({ ...inf, text: reviewTerms(inf.text) })),
      visibleCriteria: opinion.criteria,
      visibleCitations: opinion.citations,
      visibleMissingInfo: opinion.missing_info.map(reviewTerms),
      visibleAdditionalChecks: opinion.additional_checks.map(reviewTerms),
    },
  }
}

type AssistState = { id: string; be: BeReviewAssist | null; loading: boolean; error: string | null }

export function useLiveAssist(txId: string | null) {
  const [state, setState] = useState<AssistState | null>(null)

  const generate = useCallback(async (id: string) => {
    setState({ id, be: null, loading: true, error: null })
    try {
      setState({ id, be: await postReviewAssist(id), loading: false, error: null })
    } catch (error) {
      setState({ id, be: null, loading: false, error: error instanceof Error ? error.message : '분석 의견을 만들지 못했어요.' })
    }
  }, [])

  useEffect(() => {
    if (!txId) return
    const controller = new AbortController()
    setState({ id: txId, be: null, loading: true, error: null })
    getReviewAssist(txId, controller.signal).then(
      (be) => setState({ id: txId, be, loading: false, error: null }),
      (error: unknown) => {
        if (controller.signal.aborted) return
        if (error instanceof ApiError && error.status === 404) void generate(txId) // 아직 만든 적 없으면 만든다
        else setState({ id: txId, be: null, loading: false, error: error instanceof Error ? error.message : '분석 의견을 읽지 못했어요.' })
      },
    )
    return () => controller.abort()
  }, [txId, generate])

  const current = txId && state?.id === txId ? state : null
  return {
    be: current?.be ?? null,
    loading: !!txId && (!current || current.loading),
    error: current?.error ? reviewTerms(current.error) : null,
    retry: () => (txId ? generate(txId) : Promise.resolve()),
  }
}

/* ── 모의 보고서 ── */

/** BE 보고서 한 버전을 화면의 보고서 모양으로 바꾼다. 담당자 서술(reviewer_narrative)은 생성 서술과 따로 둔다. */
export type LiveReportDraft = ReportDraft & { reviewer_narrative: string; edit_reason: string | null; validation_state?: string }

export function toReportDraft(be: BeReport): LiveReportDraft {
  const s = be.sections
  const basis = s['5_suspicion_basis']
  const opinion = basis.reviewer_opinion
  const labels = { priority_report: '우선 보고 검토', investigate: '추가 조사', exclude: '제외' } as const
  return {
    report_id: be.report_id,
    case_id: be.case_id,
    tx_id: be.tx_id,
    version: be.version,
    status: be.status,
    created_at: be.created_at,
    as_of: be.as_of,
    author: be.author,
    reviewer: be.reviewer,
    previous_version: be.previous_version,
    citations: be.citations,
    validation: be.validation,
    disclaimer: be.disclaimer,
    reviewer_narrative: basis.reviewer_narrative,
    edit_reason: be.edit_reason,
    validation_state: be.validation_state,
    sections: {
      '1_institution': { institution_name: s['1_institution'].name, department: '자금세탁방지(AML) 모니터링', report_type: '모의 의심거래 보고서 초안 (시행령 제7조 제1항 기재 순서 준용)' },
      '2_date_place': { tx_time: s['2_date_place'].tx_time, as_of: be.as_of, payment_format: s['2_date_place'].channel, channel_note: `데이터 기준 시각: ${be.as_of.replace('T', ' ')}` },
      '3_counterparty': { sender: s['3_counterparty'].sender, receiver: s['3_counterparty'].receiver, related_accounts: [] },
      '4_transaction': {
        tx_id: be.tx_id,
        amount_paid: s['4_transaction'].amount_paid,
        payment_currency: s['4_transaction'].payment_currency,
        amount_received: s['4_transaction'].amount_received,
        receiving_currency: s['4_transaction'].receiving_currency,
        amount_usd: Math.round(s['4_transaction'].amount_usd * 100) / 100,
        aggregates_summary: `지급 방식 ${formatLabel(s['4_transaction'].payment_format)}`,
      },
      '5_suspicion_basis': {
        criteria: basis.criteria.map((c) => ({
          id: c.id,
          name: c.name || CRITERIA[c.id],
          met: true,
          summary: criterionValues(c.values)
            + (c.evidence_tx_ids.length ? ` · 근거 거래 ${c.evidence_tx_ids.join(', ')}` : ''),
        })),
        model_score: basis.model_score,
        rank_in_day: basis.rank_in_day,
        reviewer_opinion: opinion
          ? { opinion: opinion.opinion, label: labels[opinion.opinion], reason: opinion.reason, by: opinion.by ?? '작성자 미기재', saved_at: opinion.created_at }
          : null,
        narrative: basis.reviewer_narrative.trim()
          ? `${generatedTerms(basis.narrative)}\n\n담당자 서술: ${basis.reviewer_narrative}`
          : generatedTerms(basis.narrative),
      },
      '6_analysis_notes': {
        related_summary: s['6_analysis_notes'].related.map((r) =>
          `거래 ${r.tx_id} · ${r.hop}단계 · ${r.relation}${r.after_target ? ' (기준 거래 뒤 — 근거로 안 씀)' : ''}`),
        missing_info: s['6_analysis_notes'].unknowns.map(reviewTerms),
        additional_checks: [],
        reviewer_note: s['6_analysis_notes'].notes || undefined,
      },
    },
  }
}

/** 저장하려던 버전 뒤에 다른 사람이 먼저 저장했을 때(409). 쓰던 내용은 화면에 남겨 둔다. */
export class ReportConflictError extends Error {
  readonly baseVersion: number
  constructor(baseVersion: number) {
    super(`v${baseVersion}을 고치는 동안 다른 사람이 새 버전을 저장했어요. 최신 버전을 다시 읽었으니 내용을 확인하고 다시 저장해 주세요.`)
    this.name = 'ReportConflictError'
    this.baseVersion = baseVersion
  }
}

type ReportState = { id: string; versions: BeReport[]; loading: boolean; error: string | null }

export function useLiveReport(txId: string | null) {
  const [state, setState] = useState<ReportState | null>(null)

  const load = useCallback(async (id: string, signal?: AbortSignal) => {
    try {
      const latest = await getTxReport(id, signal)
      const versions = await getReportVersions(latest.report_id, signal)
      setState({ id, versions, loading: false, error: null })
    } catch (error) {
      if (signal?.aborted) return
      if (error instanceof ApiError && error.status === 404) setState({ id, versions: [], loading: false, error: null })
      else setState({ id, versions: [], loading: false, error: error instanceof Error ? error.message : '보고서를 읽지 못했어요.' })
    }
  }, [])

  useEffect(() => {
    if (!txId) return
    const controller = new AbortController()
    setState({ id: txId, versions: [], loading: true, error: null })
    void load(txId, controller.signal)
    return () => controller.abort()
  }, [txId, load])

  const current = txId && state?.id === txId ? state : null
  const versions = current?.versions ?? []

  async function create(): Promise<BeReport> {
    if (!txId) throw new Error('거래가 없어요.')
    const created = await postReport(txId)
    await load(txId)
    return created
  }

  async function save(body: Omit<ReportEditInput, 'base_version'>): Promise<BeReport> {
    const latest = versions[versions.length - 1]
    if (!txId || !latest) throw new Error('먼저 보고서 1판을 만들어 주세요.')
    try {
      const saved = await putReport(latest.report_id, { ...body, base_version: latest.version })
      await load(txId)
      return saved
    } catch (error) {
      // 다른 사람이 먼저 새 버전을 저장했으면(409) 버전을 다시 읽어 다음 저장이 최신 버전 위에 가게 한다
      if (error instanceof ApiError && error.status === 409) {
        await load(txId)
        throw new ReportConflictError(latest.version)
      }
      throw error
    }
  }

  return { versions, loading: !!txId && (!current || current.loading), error: current?.error ?? null, create, save }
}
