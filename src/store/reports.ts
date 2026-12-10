import { useSyncExternalStore } from 'react'
import type { ReportDraft, ReportVersionStatus } from '../types'

/**
- 모의 의심거래 보고서 초안 버전 히스토리 (D-I5).
- 저장할 때마다 version +1, 이전 버전은 덮어쓰지 않고 오래된 순으로 보존한다.
- 작성자(author) !== 검토자(reviewer) 원칙(업무규정 제82조 제2항, PUT 422)을 강제한다.
 */
export type ReportHistoryMap = Readonly<Record<string, readonly ReportDraft[]>>

let draftsByCase: ReportHistoryMap = {}
const listeners = new Set<() => void>()

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function useReportHistory(): ReportHistoryMap {
  return useSyncExternalStore(subscribe, () => draftsByCase)
}

export function getVersions(caseId: string): readonly ReportDraft[] {
  return draftsByCase[caseId] ?? []
}

export function latestReport(caseId: string): ReportDraft | undefined {
  const vs = draftsByCase[caseId]
  return vs?.[vs.length - 1]
}

export function createInitialDraft(draft: ReportDraft): { ok: true; draft: ReportDraft } | { ok: false; error: string } {
  const existing = draftsByCase[draft.case_id] ?? []
  if (existing.length > 0) {
    return { ok: false, error: '이미 v1 초안이 생성되어 있습니다. 새 버전 저장을 사용하세요.' }
  }
  if (!draft.sections['5_suspicion_basis'].reviewer_opinion) {
    return { ok: false, error: '담당자 결정(opinion)이 없는 거래는 보고서 초안을 생성할 수 없습니다 (409).' }
  }
  const v1: ReportDraft = { ...draft, version: 1, previous_version: null, status: 'draft' }
  draftsByCase = { ...draftsByCase, [draft.case_id]: [v1] }
  listeners.forEach((fn) => fn())
  return { ok: true, draft: v1 }
}

export function saveNextReportVersion(params: {
  caseId: string
  reviewer: string
  editor?: string
  status: Exclude<ReportVersionStatus, 'draft'>
  narrative: string
  reviewerNote: string
  reviewerOpinion: ReportDraft['sections']['5_suspicion_basis']['reviewer_opinion']
}): { ok: true; draft: ReportDraft } | { ok: false; error: string } {
  const prevList = draftsByCase[params.caseId] ?? []
  const prev = prevList[prevList.length - 1]
  if (!prev) {
    return { ok: false, error: '초안 v1을 먼저 생성해 주세요.' }
  }

  const isReviewed = params.status === 'reviewed'
  const actorTrimmed = (params.editor ?? params.reviewer).trim()
  const reviewerTrimmed = params.reviewer.trim()

  if (isReviewed) {
    if (!reviewerTrimmed) {
      return { ok: false, error: '검토자 이름을 입력해 주세요.' }
    }
    // 4번 수정: 이전 모든 버전의 작성자(author)·편집자 및 최초·이번 저장의 의견 작성자와 검토자가 모두 다른지 검증
    const priorContributors = new Set<string>()
    for (const v of prevList) {
      if (v.author?.trim()) priorContributors.add(v.author.trim())
      const opBy = v.sections['5_suspicion_basis'].reviewer_opinion?.by?.trim()
      if (opBy) priorContributors.add(opBy)
    }
    const nextOpBy = params.reviewerOpinion?.by?.trim()
    if (nextOpBy) priorContributors.add(nextOpBy)

    if (priorContributors.has(reviewerTrimmed)) {
      return {
        ok: false,
        error: '작성자(이전 버전 편집자 및 의견 작성자 포함)와 검토자는 동일인일 수 없습니다 (업무규정 제82조 제2항 · HTTP 422).',
      }
    }
  } else if (!actorTrimmed) {
    return { ok: false, error: '수정(편집)자 이름을 입력해 주세요.' }
  }

  const next: ReportDraft = {
    ...prev,
    version: prev.version + 1,
    status: params.status,
    created_at: new Date().toISOString(),
    // 검토 완료(reviewed) 시에는 작성자(author)와 서술(narrative)을 직전 버전 그대로 보존
    author: isReviewed ? prev.author : actorTrimmed || prev.author,
    reviewer: isReviewed ? reviewerTrimmed : prev.reviewer,
    previous_version: prev.version,
    sections: {
      ...prev.sections,
      '5_suspicion_basis': {
        ...prev.sections['5_suspicion_basis'],
        reviewer_opinion: params.reviewerOpinion ?? prev.sections['5_suspicion_basis'].reviewer_opinion,
        narrative: isReviewed ? prev.sections['5_suspicion_basis'].narrative : params.narrative,
      },
      '6_analysis_notes': {
        ...prev.sections['6_analysis_notes'],
        reviewer_note: params.reviewerNote.trim() || undefined,
      },
    },
  }

  draftsByCase = { ...draftsByCase, [params.caseId]: [...prevList, next] }
  listeners.forEach((fn) => fn())
  return { ok: true, draft: next }
}