import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  EXAMPLE_CASE_FACTS_TX100,
  FEATURED_CASES,
  buildReportDraftV1,
  buildReviewAssistScenario,
  caseFactsFor,
  filterValidatedAssist,
  findUnifiedCase,
  opinionLabel,
  reviewOpinionFor,
  type ValidationScenario,
} from '../../data/reviewReports'
import { usd } from '../../data/sample'
import { findCaseIn, useCaseFacts, useFeed } from '../live/dayFeed'
import { createInitialDraft, saveNextReportVersion, useReportHistory } from '../../store/reports'
import { useReviewLog } from '../../store/reviews'
import { saveOpinion, useServerReviews } from '../live/reviewSync'
import {
  ReportConflictError, assistSourceLabel, toAssistView, toReportDraft, useLiveAssist, useLiveReport, type LiveReportDraft,
} from '../live/liveReport'
import type { Opinion, ReportDraft, ReportVersionStatus, ReviewAssistResponse } from '../../types'
import { AssistPanel } from './AssistPanel'
import { CaseFactsPanel } from './CaseFactsPanel'
import { DecisionPanel } from './DecisionPanel'
import { ReportDraftPanel } from './ReportDraftPanel'
import styles from './ReportPage.module.css'
import { REPORT_TOP_N, outsideReportScope } from './reportScope'

const SCENARIO_OPTIONS: { key: ValidationScenario; label: string }[] = [
  { key: 'ready', label: '정상 검증' },
  { key: 'partial_error', label: '일부 문장 실패 (숨김+경고)' },
  { key: 'all_failed', label: '전체 실패 (템플릿 대체)' },
  { key: 'failed', label: '생성 실패 (재시도)' },
  { key: 'pending', label: '생성 중' },
]

/**
 * 검토 · 보고 화면. 옛 views/ReportReview를 패널 네 개로 나눠 옮겼다.
 * 상태와 저장 규칙(data · store 호출)은 그대로 두고 화면만 새 테마로 바꿨다.
 */
export function ReportPage({ focusCaseId, onBackToDesk }: {
  focusCaseId: string | null
  onBackToDesk: (dayKey: string, caseId: string) => void
}) {
  const defaultCaseId = EXAMPLE_CASE_FACTS_TX100.case_id
  const [pickedCaseId, setSelectedCaseId] = useState<string | null>(focusCaseId)

  useEffect(() => {
    if (focusCaseId) setSelectedCaseId(focusCaseId)
  }, [focusCaseId])

  const feed = useFeed()
  // 서버 목록이 있으면 메뉴로 바로 들어와도 시연 거래가 아니라 실제 목록의 1위 거래를 연다
  const choices = useMemo(() => {
    if (feed.source !== 'api') return FEATURED_CASES
    return feed.days.flatMap((day) =>
      day.cases.slice(0, REPORT_TOP_N).map((item) => ({ dayKey: day.key, dayLabel: day.label, item })))
  }, [feed])
  // 처음 연 거래를 정해 둔다. 쓰는 중에 더 앞 날짜가 마감돼도 다른 거래로 바뀌지 않는다
  const firstChoice = feed.source === 'api' ? choices[0]?.item.case_id ?? null : null
  useEffect(() => {
    if (firstChoice) setSelectedCaseId((current) => current ?? firstChoice)
  }, [firstChoice])
  const selectedCaseId = pickedCaseId ?? firstChoice ?? defaultCaseId
  const liveFound = useMemo(
    () => (feed.source === 'api' ? findCaseIn(feed.days, selectedCaseId) : null),
    [feed, selectedCaseId],
  )
  // 서버 목록 21위부터는 분석 의견 저장본이 없어 검토 · 보고에서 열지 않는다
  const outOfScope = liveFound !== null && outsideReportScope(liveFound.item.rank_in_day, feed.source)
  const found = useMemo(
    () => (outOfScope ? null : liveFound ?? findUnifiedCase(selectedCaseId)),
    [outOfScope, liveFound, selectedCaseId],
  )
  const caseEntry = found ?? choices[0] ?? FEATURED_CASES[0]
  // 요청한 거래가 목록에 없으면 거래를 고를 때까지 결정 · 보고서 칸을 열지 않는다(다른 거래에 저장되지 않게)
  const needsPick = !found && pickedCaseId !== null
  const fromApi = !needsPick && feed.source === 'api' && findCaseIn(feed.days, caseEntry.item.case_id) !== null
  const dayKey = caseEntry.dayKey
  const unifiedCase = caseEntry.item

  // BE 목록에서 온 거래는 서버가 계산한 CaseFacts를 쓰고, 읽기 전까지는 화면에서 만든 요약을 잠시 보여 준다.
  const live = useCaseFacts(fromApi ? unifiedCase.tx_id : null)
  const localFacts = useMemo(() => caseFactsFor(dayKey, unifiedCase), [dayKey, unifiedCase])
  const caseFacts = live.facts ?? localFacts
  const baseOpinion = useMemo(() => reviewOpinionFor(caseFacts, unifiedCase), [caseFacts, unifiedCase])

  // D-I6 검증 시나리오 상태
  const [scenario, setScenario] = useState<ValidationScenario>('ready')
  const [showErrorDetails, setShowErrorDetails] = useState(false)

  useEffect(() => {
    setShowErrorDetails(false)
  }, [selectedCaseId, scenario])

  const sampleAssist = useMemo(
    () => buildReviewAssistScenario(caseFacts, baseOpinion, scenario),
    [caseFacts, baseOpinion, scenario],
  )
  const sampleFiltered = useMemo(
    () =>
      sampleAssist.ai_assist
        ? filterValidatedAssist(caseFacts, sampleAssist.ai_assist, sampleAssist.validation)
        : null,
    [caseFacts, sampleAssist],
  )

  // BE 목록에서 온 거래는 BE가 만들고 검증한 분석 의견을 쓴다(검증 실패 문장은 BE가 이미 뺌)
  const liveAssist = useLiveAssist(fromApi ? unifiedCase.tx_id : null)
  const liveAssistView = useMemo(() => (liveAssist.be ? toAssistView(liveAssist.be) : null), [liveAssist.be])
  const assistResponse: ReviewAssistResponse = fromApi
    ? liveAssistView?.response ?? {
        status: liveAssist.error ? 'failed' : 'pending',
        ai_assist: null,
        validation: liveAssist.error
          ? { ok: false, issues: [{ code: 'REQUEST_FAILED', where: 'opinion', message: liveAssist.error, severity: 'error' }] }
          : { ok: true, issues: [] },
        generated_at: '',
        as_of: caseFacts.as_of,
      }
    : sampleAssist
  const filtered = fromApi ? liveAssistView?.filtered ?? null : sampleFiltered

  // D-I4: 담당자 결정(opinion) — AI 권고와 이름·화면·상태 완전 분리 (미리 채우지 않음)
  // 의견 작성자(opinionAuthorName)와 보고서 검토자(reviewerName) 입력 분리
  const reviewLog = useReviewLog()
  const savedHistory = reviewLog[caseFacts.case_id] ?? []
  const savedReview = savedHistory[savedHistory.length - 1]

  const [opinionInput, setOpinionInput] = useState<Opinion | null>(savedReview?.opinion ?? null)
  const [reasonInput, setReasonInput] = useState<string>(savedReview?.reason ?? '')
  // 작성자는 BE에 by로 저장되므로 팀원 이름을 미리 넣지 않는다(비우면 '담당자')
  const [opinionAuthorName, setOpinionAuthorName] = useState<string>('')
  // 검토자 · 수정자도 미리 채우지 않는다(검토하지 않은 사람이 검토 완료자로 남지 않게)
  const [reviewerName, setReviewerName] = useState<string>('')
  const [opinionSavedMsg, setOpinionSavedMsg] = useState<string | null>(null)
  const [savingOpinion, setSavingOpinion] = useState(false)
  // 결정 저장이 성공할 때마다 늘려 각인 모션을 재생한다(거래를 바꾸면 0으로)
  const [stampKey, setStampKey] = useState(0)

  useEffect(() => {
    const latestRev = (reviewLog[caseFacts.case_id] ?? []).slice(-1)[0]
    setOpinionInput(latestRev?.opinion ?? null)
    setReasonInput(latestRev?.reason ?? '')
    setOpinionSavedMsg(null)
  }, [caseFacts.case_id, savedReview?.savedAt])
  useEffect(() => setStampKey(0), [caseFacts.case_id])

  // BE 목록에서 온 거래면 그날 BE에 저장된 의견을 먼저 읽어 온다
  useServerReviews(fromApi ? feed.days.find((d) => d.key === dayKey) : undefined, fromApi ? 'api' : 'sample')

  async function handleSaveOpinion(e: FormEvent) {
    e.preventDefault()
    if (!opinionInput || !reasonInput.trim() || savingOpinion) return
    setSavingOpinion(true)
    try {
      await saveOpinion({
        key: caseFacts.case_id,
        txId: unifiedCase.tx_id,
        opinion: opinionInput,
        reason: reasonInput.trim(),
        by: opinionAuthorName.trim() || '담당자',
        source: fromApi ? 'api' : 'sample',
      })
      setOpinionSavedMsg(fromApi ? '담당자 결정이 서버에 저장되었습니다.' : '담당자 결정이 저장되었습니다.')
      setStampKey((k) => k + 1)
    } catch (error) {
      setOpinionSavedMsg(`BE에 저장하지 못했어요: ${error instanceof Error ? error.message : '알 수 없는 오류'}`)
    } finally {
      setSavingOpinion(false)
    }
  }

  // D-I5: 보고서 초안 & 버전 히스토리
  const reportHistoryMap = useReportHistory()
  const liveReport = useLiveReport(fromApi ? unifiedCase.tx_id : null)
  const liveVersions = useMemo(() => liveReport.versions.map(toReportDraft), [liveReport.versions])
  const versions: readonly ReportDraft[] = fromApi ? liveVersions : reportHistoryMap[caseFacts.case_id] ?? []
  const latestDraft = versions[versions.length - 1] ?? null
  const [editReason, setEditReason] = useState('')
  // BE 보고서는 생성 서술을 고칠 수 없고, 담당자 서술(reviewer_narrative)만 따로 고친다
  const editableNarrative = (draft: ReportDraft | null) =>
    !draft ? '' : fromApi ? (draft as LiveReportDraft).reviewer_narrative ?? '' : draft.sections['5_suspicion_basis'].narrative

  const [viewingVersion, setViewingVersion] = useState<number | null>(null)
  const [narrativeEdit, setNarrativeEdit] = useState('')
  const [reviewerNoteEdit, setReviewerNoteEdit] = useState('')
  const [nextStatus, setNextStatus] = useState<Exclude<ReportVersionStatus, 'draft'>>('revised')
  // 저장 · 생성 단추 두 번 눌림 방지
  const [savingReport, setSavingReport] = useState(false)
  // 409로 최신 버전을 다시 읽을 때는 쓰던 서술 · 메모를 덮지 않는다
  const keepEdits = useRef(false)
  const reviewPreservesNarrative = nextStatus === 'reviewed'
  const editedNarrativeNeedsRevision = reviewPreservesNarrative && latestDraft !== null &&
    narrativeEdit.trim() !== editableNarrative(latestDraft).trim()
  const [reportError, setReportError] = useState<string | null>(null)
  const [reportSuccess, setReportSuccess] = useState<string | null>(null)

  const previewDraft = useMemo(() => {
    if (!assistResponse.ai_assist || !filtered) return null
    const placeholderReview = savedReview ?? {
      caseId: caseFacts.case_id,
      opinion: 'investigate' as Opinion,
      reason: '미리보기',
      by: '미지정',
      savedAt: new Date().toISOString(),
    }
    const base = buildReportDraftV1({
      facts: caseFacts,
      assist: assistResponse.ai_assist,
      filtered,
      validation: assistResponse.validation,
      review: placeholderReview,
    })
    if (!savedReview) {
      base.sections['5_suspicion_basis'].reviewer_opinion = null
    }
    return base
  }, [assistResponse, filtered, caseFacts, savedReview])

  const activeDraft: ReportDraft | null = useMemo(() => {
    if (versions.length === 0) return previewDraft
    if (viewingVersion !== null) {
      return versions.find((v) => v.version === viewingVersion) ?? latestDraft
    }
    return latestDraft
  }, [versions, viewingVersion, latestDraft, previewDraft])

  useEffect(() => {
    setViewingVersion(null)
    setReportError(null)
    setReportSuccess(null)
    setEditReason('')
  }, [caseFacts.case_id])

  useEffect(() => {
    if (keepEdits.current) {
      keepEdits.current = false
      return
    }
    if (latestDraft) {
      setNarrativeEdit(editableNarrative(latestDraft))
      setReviewerNoteEdit(latestDraft.sections['6_analysis_notes'].reviewer_note ?? '')
    } else if (previewDraft) {
      setNarrativeEdit(fromApi ? '' : previewDraft.sections['5_suspicion_basis'].narrative)
      setReviewerNoteEdit('')
    }
  }, [latestDraft?.report_id, latestDraft?.version, previewDraft?.sections['5_suspicion_basis'].narrative])

  async function handleCreateV1() {
    if (savingReport) return
    setReportError(null)
    setReportSuccess(null)
    if (fromApi) {
      setSavingReport(true)
      try {
        const created = await liveReport.create()
        setViewingVersion(created.version)
        setReportSuccess(`보고서 초안 v${created.version}을 BE에 만들었습니다 (작성: ${created.author}).`)
      } catch (error) {
        setReportError(`보고서를 만들지 못했어요: ${error instanceof Error ? error.message : '알 수 없는 오류'}`)
      } finally {
        setSavingReport(false)
      }
      return
    }
    if (!savedReview) {
      setReportError('담당자 결정을 먼저 저장해야 보고서 초안을 만들 수 있어요.')
      return
    }
    if (!assistResponse.ai_assist || !filtered) {
      setReportError('분석 의견 생성이 완료된 뒤 초안 v1을 발행할 수 있습니다.')
      return
    }
    const v1 = buildReportDraftV1({
      facts: caseFacts,
      assist: assistResponse.ai_assist,
      filtered,
      validation: assistResponse.validation,
      review: savedReview,
    })
    const res = createInitialDraft(v1)
    if (!res.ok) {
      setReportError(res.error)
      return
    }
    setViewingVersion(1)
    setReportSuccess('보고서 초안 v1 (작성자: AI)을 생성했습니다.')
  }

  async function handleSaveNextVersion(e: FormEvent) {
    e.preventDefault()
    if (savingReport) return
    setReportError(null)
    setReportSuccess(null)
    if (!latestDraft) return
    if (editedNarrativeNeedsRevision) {
      setReportError('변경한 서술은 수정본으로 먼저 저장해 주세요.')
      return
    }
    if (fromApi) {
      const name = reviewerName.trim()
      if (!name) {
        setReportError(nextStatus === 'reviewed' ? '검토자 이름을 적어 주세요.' : '수정한 사람 이름을 적어 주세요.')
        return
      }
      const narrativeChanged = narrativeEdit.trim() !== editableNarrative(latestDraft).trim()
      const noteChanged = reviewerNoteEdit.trim() !== (latestDraft.sections['6_analysis_notes'].reviewer_note ?? '').trim()
      if ((narrativeChanged || noteChanged) && !editReason.trim()) {
        setReportError('서술이나 메모를 고쳤으면 고친 이유를 적어 주세요.')
        return
      }
      setSavingReport(true)
      try {
        const saved = await liveReport.save({
          // 검토 완료는 내용을 바꾸지 않으므로 작성자는 그대로 두고 검토자만 붙인다
          author: nextStatus === 'reviewed' ? latestDraft.author : name,
          reviewer: nextStatus === 'reviewed' ? name : undefined,
          status: nextStatus,
          ...(narrativeChanged ? { reviewer_narrative: narrativeEdit.trim() } : {}),
          ...(noteChanged ? { notes: reviewerNoteEdit.trim() } : {}),
          ...(narrativeChanged || noteChanged ? { edit_reason: editReason.trim() } : {}),
        })
        setViewingVersion(saved.version)
        setEditReason('')
        setReportSuccess(
          saved.status === 'reviewed'
            ? `보고서 v${saved.version} (검토자: ${saved.reviewer}) 검토 완료를 BE에 저장했습니다.`
            : `보고서 v${saved.version} (편집자: ${saved.author}) 수정본을 BE에 저장했습니다.`,
        )
      } catch (error) {
        if (error instanceof ReportConflictError) {
          keepEdits.current = true
          setReportError(error.message)
        } else {
          setReportError(`BE에 저장하지 못했어요: ${error instanceof Error ? error.message : '알 수 없는 오류'}`)
        }
      } finally {
        setSavingReport(false)
      }
      return
    }
    const res = saveNextReportVersion({
      caseId: caseFacts.case_id,
      reviewer: reviewerName,
      editor: reviewerName,
      status: nextStatus,
      narrative: narrativeEdit.trim() || latestDraft.sections['5_suspicion_basis'].narrative,
      reviewerNote: reviewerNoteEdit,
      reviewerOpinion: savedReview
        ? {
            opinion: savedReview.opinion,
            label: opinionLabel(savedReview.opinion),
            reason: savedReview.reason,
            by: savedReview.by,
            saved_at: savedReview.savedAt,
          }
        : latestDraft.sections['5_suspicion_basis'].reviewer_opinion,
    })
    if (!res.ok) {
      setReportError(res.error)
      return
    }
    setViewingVersion(res.draft.version)
    setReportSuccess(
      res.draft.status === 'reviewed'
        ? `보고서 v${res.draft.version} (검토자: ${res.draft.reviewer}) 검토 완료 저장되었습니다.`
        : `보고서 v${res.draft.version} (편집자: ${res.draft.author}) 수정본이 저장되었습니다.`,
    )
  }

  return (
    <section className={styles.page}>
      <div className={styles.toolbar}>
        <label className={styles.picker}>
          <span>검토할 거래</span>
          <select value={needsPick ? '' : caseFacts.case_id} onChange={(e) => setSelectedCaseId(e.target.value)}>
            {needsPick && <option value="" disabled>거래를 골라 주세요</option>}
            {choices.map((fc) => (
              <option key={fc.item.case_id} value={fc.item.case_id}>
                {fc.dayLabel} · {fc.item.rank_in_day}위 · {fc.item.name} · {usd(fc.item.candidate.usd)}
              </option>
            ))}
            {!needsPick && !choices.some((fc) => fc.item.case_id === caseFacts.case_id) && (
              <option value={caseFacts.case_id}>
                {caseEntry.dayLabel} · {unifiedCase.rank_in_day}위 · {unifiedCase.name} · {usd(unifiedCase.candidate.usd)}
              </option>
            )}
          </select>
        </label>

        {!fromApi && !needsPick && <details className={styles.simWrap}>
          <summary>시연용 · AI 의견 검증 상태 바꿔 보기</summary>
        <div className={styles.scenarios} role="group" aria-label="AI 의견 검증 상태 시연">
          {SCENARIO_OPTIONS.map((opt) => (
            <button key={opt.key} type="button" aria-pressed={scenario === opt.key} onClick={() => setScenario(opt.key)}>
              {opt.label}
            </button>
          ))}
        </div>
        </details>}

        <button type="button" className={styles.button} onClick={() => onBackToDesk(liveFound && outOfScope ? liveFound.dayKey : dayKey, needsPick ? pickedCaseId : unifiedCase.id)}>
          ← 오늘 검토로 돌아가기
        </button>
        {needsPick && (feed.status === 'loading'
          ? <p role="status">거래 목록을 읽는 중이에요.</p>
          : outOfScope && liveFound
            ? <p className={styles.error} role="alert">이 거래는 그날 {liveFound.item.rank_in_day}위예요. 검토·보고는 분석 의견이 준비된 상위 {REPORT_TOP_N}건만 다뤄요. 위에서 거래를 고르거나 오늘 검토에서 의견을 남겨 주세요.</p>
            : <p className={styles.error} role="alert">요청한 거래({pickedCaseId})가 지금 목록에 없어요. 위에서 거래를 고르면 결정과 보고서를 쓸 수 있어요.</p>)}
      </div>

      {!needsPick && <div className={styles.grid}>
        <div className={styles.side}>
          <CaseFactsPanel facts={caseFacts} source={live.facts ? 'api' : fromApi ? (live.error ? 'error' : 'loading') : 'sample'} />
          <AssistPanel response={assistResponse} filtered={filtered} facts={caseFacts} showErrorDetails={showErrorDetails}
            onToggleErrors={() => setShowErrorDetails((v) => !v)}
            onRetry={() => (fromApi ? void liveAssist.retry() : setScenario('ready'))}
            sourceLabel={fromApi ? assistSourceLabel(liveAssist.be?.mode) : null} />
          <DecisionPanel
            recommendation={assistResponse.ai_assist?.ai_recommendation ?? null}
            savedReview={savedReview}
            author={opinionAuthorName}
            opinion={opinionInput}
            reason={reasonInput}
            savedMessage={opinionSavedMsg}
            saving={savingOpinion}
            stampKey={stampKey}
            facts={caseFacts}
            onAuthor={setOpinionAuthorName}
            onOpinion={setOpinionInput}
            onReason={setReasonInput}
            onSubmit={handleSaveOpinion}
          />
        </div>
        <div className={styles.doc}>
          <ReportDraftPanel
            versions={versions}
            activeDraft={activeDraft}
            latestDraft={latestDraft}
            viewingVersion={viewingVersion}
            canCreate={!savingReport && !!savedReview && (fromApi ? !liveReport.loading : !!assistResponse.ai_assist)}
            createHint={!savedReview
              ? '「AI 권고와 담당자 결정」 칸에서 결정을 저장하면 만들 수 있어요'
              : !fromApi && !assistResponse.ai_assist ? '분석 의견 생성이 끝나면 만들 수 있어요' : undefined}
            saving={savingReport}
            error={reportError}
            success={reportSuccess}
            reviewerName={reviewerName}
            nextStatus={nextStatus}
            narrative={narrativeEdit}
            reviewerNote={reviewerNoteEdit}
            narrativeLocked={reviewPreservesNarrative}
            narrativeNeedsRevision={editedNarrativeNeedsRevision}
            onCreate={() => void handleCreateV1()}
            onView={setViewingVersion}
            onReviewerName={setReviewerName}
            onNextStatus={setNextStatus}
            onNarrative={setNarrativeEdit}
            onReviewerNote={setReviewerNoteEdit}
            onSubmit={(event) => void handleSaveNextVersion(event)}
            live={fromApi ? { editReason, onEditReason: setEditReason, loading: liveReport.loading, error: liveReport.error } : undefined}
          />
        </div>
      </div>}
    </section>
  )
}
