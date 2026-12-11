import { useEffect, useMemo, useState } from 'react'
import {
  EXAMPLE_CASE_FACTS_TX100,
  FEATURED_CASES,
  LAW_KB_META,
  REPORT_DISCLAIMER,
  aiRecommendationLabel,
  buildReportDraftV1,
  buildReviewAssistScenario,
  caseFactsFor,
  filterValidatedAssist,
  findUnifiedCase,
  opinionLabel,
  reviewOpinionFor,
  type ValidationScenario,
} from '../data/reviewReports'
import { CRITERIA, DAYS, OPINIONS } from '../data/sample'
import { createInitialDraft, saveNextReportVersion, useReportHistory } from '../store/reports'
import { record, useReviewLog } from '../store/reviews'
import type { Opinion, ReportDraft, ReportVersionStatus } from '../types'
import './ReportReview.css'

type Props = {
  focusCaseId: string | null
  onBackToDesk: (dayKey: string, caseId: string) => void
}

const STATUS_LABEL: Record<ReportDraft['status'], string> = {
  draft: '초안 (draft)',
  revised: '수정본 (revised)',
  reviewed: '검토 완료 (reviewed)',
}

const SCENARIO_OPTIONS: { key: ValidationScenario; label: string }[] = [
  { key: 'ready', label: '정상 검증 (ready)' },
  { key: 'partial_error', label: '일부 문장 실패 (숨김+경고)' },
  { key: 'all_failed', label: '전체 실패 (템플릿 대체)' },
  { key: 'failed', label: '생성 실패 (재시도)' },
  { key: 'pending', label: '생성 중 (pending)' },
]

export default function ReportReview({ focusCaseId, onBackToDesk }: Props) {
  const defaultCaseId = EXAMPLE_CASE_FACTS_TX100.case_id
  const [selectedCaseId, setSelectedCaseId] = useState<string>(focusCaseId || defaultCaseId)

  useEffect(() => {
    if (focusCaseId) setSelectedCaseId(focusCaseId)
  }, [focusCaseId])

  const caseEntry = useMemo(
    () => findUnifiedCase(selectedCaseId) ?? FEATURED_CASES[0],
    [selectedCaseId],
  )
  const dayKey = caseEntry.dayKey
  const unifiedCase = caseEntry.item

  const caseFacts = useMemo(() => caseFactsFor(dayKey, unifiedCase), [dayKey, unifiedCase])
  const baseOpinion = useMemo(() => reviewOpinionFor(caseFacts, unifiedCase), [caseFacts, unifiedCase])

  // D-I6 검증 시나리오 상태
  const [scenario, setScenario] = useState<ValidationScenario>('ready')
  const [showErrorDetails, setShowErrorDetails] = useState(false)

  useEffect(() => {
    setShowErrorDetails(false)
  }, [selectedCaseId, scenario])

  const assistResponse = useMemo(
    () => buildReviewAssistScenario(caseFacts, baseOpinion, scenario),
    [caseFacts, baseOpinion, scenario],
  )

  const filtered = useMemo(
    () =>
      assistResponse.ai_assist
        ? filterValidatedAssist(caseFacts, assistResponse.ai_assist, assistResponse.validation)
        : null,
    [caseFacts, assistResponse],
  )

  // D-I4: 담당자 결정(opinion) — AI 권고와 이름·화면·상태 완전 분리 (미리 채우지 않음)
  // 4번 수정: 의견 작성자(opinionAuthorName)와 보고서 검토자(reviewerName) 입력 분리
  const reviewLog = useReviewLog()
  const savedHistory = reviewLog[caseFacts.case_id] ?? []
  const savedReview = savedHistory[savedHistory.length - 1]

  const [opinionInput, setOpinionInput] = useState<Opinion | null>(savedReview?.opinion ?? null)
  const [reasonInput, setReasonInput] = useState<string>(savedReview?.reason ?? '')
  const [opinionAuthorName, setOpinionAuthorName] = useState<string>('김성진 (의견 작성자)')
  const [reviewerName, setReviewerName] = useState<string>('이성진 (검토자)')
  const [opinionSavedMsg, setOpinionSavedMsg] = useState<string | null>(null)

  useEffect(() => {
    const latestRev = (reviewLog[caseFacts.case_id] ?? []).slice(-1)[0]
    setOpinionInput(latestRev?.opinion ?? null)
    setReasonInput(latestRev?.reason ?? '')
    setOpinionSavedMsg(null)
  }, [caseFacts.case_id, reviewLog])

  function handleSaveOpinion(e: React.FormEvent) {
    e.preventDefault()
    if (!opinionInput || !reasonInput.trim()) return
    record(caseFacts.case_id, opinionInput, reasonInput.trim(), opinionAuthorName.trim() || '담당자')
    setOpinionSavedMsg('담당자 결정이 저장되었습니다.')
  }

  // D-I5: 보고서 초안 & 버전 히스토리
  const reportHistoryMap = useReportHistory()
  const versions = reportHistoryMap[caseFacts.case_id] ?? []
  const latestDraft = versions[versions.length - 1] ?? null

  const [viewingVersion, setViewingVersion] = useState<number | null>(null)
  const [narrativeEdit, setNarrativeEdit] = useState('')
  const [reviewerNoteEdit, setReviewerNoteEdit] = useState('')
  const [nextStatus, setNextStatus] = useState<Exclude<ReportVersionStatus, 'draft'>>('reviewed')
  const reviewPreservesNarrative = nextStatus === 'reviewed'
  const editedNarrativeNeedsRevision = reviewPreservesNarrative && latestDraft !== null &&
    narrativeEdit.trim() !== latestDraft.sections['5_suspicion_basis'].narrative.trim()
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
  }, [caseFacts.case_id])

  useEffect(() => {
    if (latestDraft) {
      setNarrativeEdit(latestDraft.sections['5_suspicion_basis'].narrative)
      setReviewerNoteEdit(latestDraft.sections['6_analysis_notes'].reviewer_note ?? '')
    } else if (previewDraft) {
      setNarrativeEdit(previewDraft.sections['5_suspicion_basis'].narrative)
      setReviewerNoteEdit('')
    }
  }, [latestDraft?.version, previewDraft?.sections['5_suspicion_basis'].narrative])

  function handleCreateV1() {
    setReportError(null)
    setReportSuccess(null)
    if (!savedReview) {
      setReportError('담당자 결정(opinion)이 없는 거래는 보고서 초안을 생성할 수 없습니다 (BE 409 규칙).')
      return
    }
    if (!assistResponse.ai_assist || !filtered) {
      setReportError('심사 의견 생성이 완료된 뒤 초안 v1을 발행할 수 있습니다.')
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

  function handleSaveNextVersion(e: React.FormEvent) {
    e.preventDefault()
    setReportError(null)
    setReportSuccess(null)
    if (!latestDraft) return
    if (editedNarrativeNeedsRevision) {
      setReportError('변경한 서술은 수정본으로 먼저 저장해 주세요.')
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

  const domesticCitations =
    filtered?.visibleCitations.filter((c) => LAW_KB_META[c.doc_id]?.kind === 'domestic_law') ?? []
  const foreignCitations =
    filtered?.visibleCitations.filter((c) => LAW_KB_META[c.doc_id]?.kind !== 'domestic_law') ?? []

  return (
    <section className="rview">
      {/* 상단 바 */}
      <header className="rhead">
        <div className="rhead-main">
          <div>
            <p className="eyebrow">D-I3 · D-I4 · D-I5 · D-I6 · D-I7 명세 준수 화면</p>
            <h1 className="serif">심사 결과 및 보고서 검토</h1>
          </div>
          <div className="rhead-actions">
            <label className="case-picker">
              <span>검토 케이스</span>
              <select value={caseFacts.case_id} onChange={(e) => setSelectedCaseId(e.target.value)}>
                {FEATURED_CASES.map((fc) => (
                  <option key={fc.item.case_id} value={fc.item.case_id}>
                    [{fc.dayLabel}] #{fc.item.rank_in_day} {fc.item.name} ({fc.item.case_id})
                  </option>
                ))}
                {!FEATURED_CASES.some((fc) => fc.item.case_id === caseFacts.case_id) && (
                  <option value={caseFacts.case_id}>
                    [{DAYS.find((d) => d.key === dayKey)?.label}] #{unifiedCase.rank_in_day} {unifiedCase.name} (
                    {caseFacts.case_id})
                  </option>
                )}
              </select>
            </label>

            <button
              type="button"
              className="back-btn"
              onClick={() => onBackToDesk(dayKey, unifiedCase.id)}
            >
              ← 오늘 검토로 돌아가기
            </button>
          </div>
        </div>

        <div className="sim-bar" role="group" aria-label="D-I6 검증 상태 시뮬레이션">
          <span className="sim-label">검증 상태 확인 (D-I6):</span>
          {SCENARIO_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              className={scenario === opt.key ? 'on' : undefined}
              onClick={() => setScenario(opt.key)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </header>

      <div className="rgrid">
        {/* 좌측: CaseFacts + 심사 의견(D-I6/D-I7) + D-I4 담당자 결정 */}
        <div className="rcol">
          {/* CaseFacts 요약 */}
          <article className="rcard facts-card">
            <div className="rcard-head">
              <h2 className="serif">거래 사실 요약 (CaseFacts)</h2>
              <span className="meta-pill">
                <code>{caseFacts.case_id}</code> · 기준 버전 {caseFacts.criteria_version}
              </span>
            </div>

            <div className="cf-grid">
              <div>
                <span className="k">거래 ID · 시각 (tx_time)</span>
                <strong className="v serif">
                  TX{caseFacts.target.tx_id} · {caseFacts.tx_time.replace('T', ' ').slice(0, 16)}
                </strong>
              </div>
              <div>
                <span className="k">계좌 흐름</span>
                <strong className="v serif">
                  {caseFacts.target.sender} → {caseFacts.target.receiver}
                </strong>
              </div>
              <div>
                <span className="k">거래 금액 (USD 환산)</span>
                <strong className="v serif">
                  {caseFacts.target.amount_usd.toLocaleString('en-US')} USD ({caseFacts.target.payment_format})
                </strong>
              </div>
              <div>
                <span className="k">위험 점수 · 일별 순위</span>
                <strong className="v serif red">
                  {caseFacts.score.toFixed(2)} (#{caseFacts.rank_in_day})
                </strong>
              </div>
              <div>
                <span className="k">화면 기준 시각 (visible_until)</span>
                <span className="v">{caseFacts.as_of.replace('T', ' ')}</span>
              </div>
              <div>
                <span className="k">직전 24시간 집계</span>
                <span className="v">
                  입금 {(caseFacts.aggregates.sender_in_24h_usd_sum ?? 0).toLocaleString('en-US')} / 출금{' '}
                  {(caseFacts.aggregates.sender_out_24h_usd_sum ?? 0).toLocaleString('en-US')} USD
                </span>
              </div>
            </div>

            <div className="cf-criteria">
              <h3>심사 기준 ①~⑤</h3>
              <ul>
                {caseFacts.criteria.map((cr) => {
                  const cls = cr.met === true ? 'met' : cr.met === null ? 'unk' : 'unmet'
                  const badge = cr.met === true ? '해당' : cr.met === null ? '판단 불가' : '미해당'
                  return (
                    <li key={cr.id} className={cls}>
                      <span className="cbadge">{badge}</span>
                      <span>
                        {cr.id}. {CRITERIA[cr.id]}
                      </span>
                      <small>
                        {Object.entries(cr.values)
                          .map(([k, v]) => `${k}=${v}`)
                          .join(', ')}
                      </small>
                    </li>
                  )
                })}
              </ul>
            </div>

            {caseFacts.related.length > 0 && (
              <div className="cf-related">
                <h3>관련 거래 (related)</h3>
                <ul>
                  {caseFacts.related.map((rel) => (
                    <li key={rel.tx.tx_id}>
                      <span className="t">{rel.tx.timestamp.slice(11, 16)}</span>
                      <span className="dir">{rel.direction === 'in' ? '입금' : '출금'}</span>
                      <span>
                        {rel.tx.sender} → {rel.tx.receiver} ({rel.tx.amount_usd.toLocaleString('en-US')} USD)
                      </span>
                      <span className="rel-note">{rel.relation}</span>
                      {rel.after_target && (
                        <span className="after-tag" title="tx_time 이후 사후 거래 — 심사 기준 해당 근거로 사용하지 않음">
                          after_target (기준 근거 제외)
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </article>

          {/* D-I6: AI 심사 의견 (사실 / 추론 / 출처 분리 + 검증 실패 숨김 & 템플릿 대체) */}
          <article className="rcard assist-card">
            <div className="rcard-head">
              <h2 className="serif">RAG 심사 의견 보조</h2>
              {assistResponse.ai_assist && (
                <span className="meta-pill">
                  생성기: {assistResponse.ai_assist.generator.mode} / {assistResponse.ai_assist.generator.prompt_version}
                </span>
              )}
            </div>

            {assistResponse.status === 'pending' && (
              <div className="state-box pending" role="status">
                <p>심사 의견과 근거를 생성하고 검증하는 중입니다...</p>
              </div>
            )}

            {assistResponse.status === 'failed' && (
              <div className="state-box failed" role="alert">
                <p>
                  <b>생성 실패:</b> {assistResponse.validation.issues[0]?.message ?? '심사 의견을 불러오지 못했습니다.'}
                </p>
                <button type="button" className="retry-btn" onClick={() => setScenario('ready')}>
                  다시 시도
                </button>
              </div>
            )}

            {filtered && assistResponse.ai_assist && (
              <>
                {/* D-I6 경고 배너 */}
                {filtered.hiddenErrors.length > 0 && (
                  <div className="val-banner" role="alert">
                    <div className="val-banner-top">
                      <strong>
                        ⚠ 검증 오류 {filtered.hiddenErrors.length}건 감지 — 실패한 문장은 기본 숨김 처리되었습니다 (D-I6)
                      </strong>
                      <button
                        type="button"
                        className="toggle-err"
                        onClick={() => setShowErrorDetails((v) => !v)}
                      >
                        {showErrorDetails ? '오류 상세 접기' : '오류 내역 보기'}
                      </button>
                    </div>
                    {filtered.usedTemplateFallback && (
                      <p className="fallback-note">
                        사실 문장이 전부 검증에 실패하여 <b>CaseFacts 기반 기본 템플릿 문장</b>으로 자동 대체했습니다.
                      </p>
                    )}
                    {showErrorDetails && (
                      <ul className="err-list">
                        {filtered.hiddenErrors.map((iss, idx) => (
                          <li key={idx}>
                            <code>{iss.where}</code> · <code>{iss.code}</code>: {iss.message}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {/* 사실 vs 추론 분리 */}
                <div className="split-fi">
                  <section className="fi-sec" aria-label="사실 문장">
                    <h3>
                      사실 (Facts)
                      {filtered.usedTemplateFallback && <span className="tpl-badge">기본 템플릿 대체됨</span>}
                    </h3>
                    <ul>
                      {filtered.visibleFacts.map((f, i) => (
                        <li key={i}>
                          <p>{f.text}</p>
                          <div className="refs">
                            {f.refs.map((r) => (
                              <code key={r}>{r}</code>
                            ))}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>

                  <section className="fi-sec" aria-label="추론 및 해석">
                    <h3>추론 · 해석 (Inferences · 단정 금지)</h3>
                    {filtered.visibleInferences.length > 0 ? (
                      <ul>
                        {filtered.visibleInferences.map((inf, i) => (
                          <li key={i}>
                            <p>{inf.text}</p>
                            <div className="refs">
                              {inf.basis_refs.map((r) => (
                                <code key={r}>{r}</code>
                              ))}
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="muted">검증을 통과한 추론 문장이 없어 숨김 처리되었습니다.</p>
                    )}
                  </section>
                </div>

                {/* 출처: 국내 법령 vs 해외 참고 자료 구분 (D-I7) */}
                <div className="citations-sec">
                  <h3>관련 근거 및 참고 출처 (D-I7)</h3>
                  <div className="cit-cols">
                    <div className="cit-group">
                      <h4>국내 법령 (지식베이스 조각)</h4>
                      {domesticCitations.length > 0 ? (
                        <ul>
                          {domesticCitations.map((c) => {
                            const kb = LAW_KB_META[c.doc_id]
                            return (
                              <li key={c.doc_id}>
                                <div className="cit-top">
                                  <code>{c.doc_id}</code>
                                  {c.article && <span className="art">{c.article}</span>}
                                  <span className="purp">{c.purpose}</span>
                                </div>
                                {kb && (
                                  <p className="kb-meta">
                                    {kb.law_name} · {kb.title}
                                    {kb.effective_date && ` (시행 ${kb.effective_date})`}
                                  </p>
                                )}
                              </li>
                            )
                          })}
                        </ul>
                      ) : (
                        <p className="muted">표시할 국내 법령 인용이 없습니다.</p>
                      )}
                    </div>

                    <div className="cit-group foreign">
                      <h4>해외 참고 자료 (법적 근거 아님)</h4>
                      {foreignCitations.length > 0 ? (
                        <ul>
                          {foreignCitations.map((c) => {
                            const kb = LAW_KB_META[c.doc_id]
                            return (
                              <li key={c.doc_id}>
                                <div className="cit-top">
                                  <code>{c.doc_id}</code>
                                  <span className="purp">{c.purpose}</span>
                                </div>
                                {kb && <p className="kb-meta">{kb.law_name} (요약 · 참고 링크)</p>}
                              </li>
                            )
                          })}
                        </ul>
                      ) : (
                        <p className="muted">해외 참고 자료 없음.</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* 미확인 정보 및 추가 확인 (6번 수정: 검증 error 문장 숨김 적용) */}
                <div className="extra-sec">
                  <div>
                    <h4>확인하지 못한 정보 (missing_info)</h4>
                    <ul>
                      {filtered.visibleMissingInfo.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4>추가 확인 사항 (additional_checks)</h4>
                    <ul>
                      {filtered.visibleAdditionalChecks.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </>
            )}
          </article>

          {/* D-I4: AI 권고 vs 담당자 결정 완전 분리 */}
          <article className="rcard decision-card">
            <div className="rcard-head">
              <h2 className="serif">AI 권고 vs 담당자 최종 결정 (D-I4)</h2>
              <span className="meta-pill">이름 · 화면 · 저장 필드 분리</span>
            </div>

            <div className="di4-split">
              <div className="ai-rec-box">
                <span className="box-label">AI 권고 (ai_recommendation · 참고용)</span>
                {assistResponse.ai_assist ? (
                  <>
                    <p className="rec-val serif">
                      {aiRecommendationLabel(assistResponse.ai_assist.ai_recommendation)}
                    </p>
                    <code className="rec-code">{assistResponse.ai_assist.ai_recommendation}</code>
                    <p className="rec-note">
                      AI 권고일 뿐 담당자 결정이 아닙니다. 아래 담당자 의견 칸에 자동으로 채워지지 않습니다.
                    </p>
                  </>
                ) : (
                  <p className="muted">심사 의견 대기/실패 상태입니다.</p>
                )}
              </div>

              <form className="human-dec-box" onSubmit={handleSaveOpinion}>
                <span className="box-label">
                  담당자 결정 (BE <code>opinion</code>)
                </span>
                <label className="author-input">
                  <span>의견 작성자</span>
                  <input
                    type="text"
                    value={opinionAuthorName}
                    onChange={(e) => setOpinionAuthorName(e.target.value)}
                    placeholder="의견 작성자 이름"
                  />
                </label>
                <div className="dec-ops" role="radiogroup" aria-label="담당자 결정">
                  {OPINIONS.map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      role="radio"
                      aria-checked={opinionInput === o.value}
                      className={opinionInput === o.value ? 'on' : undefined}
                      onClick={() => setOpinionInput(o.value)}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  value={reasonInput}
                  onChange={(e) => setReasonInput(e.target.value)}
                  placeholder="담당자 판단 사유를 입력하세요 (필수)"
                  aria-label="담당자 판단 사유"
                />
                <div className="dec-foot">
                  <button
                    type="submit"
                    className="save-op"
                    disabled={!opinionInput || !reasonInput.trim()}
                  >
                    {savedReview ? '담당자 결정 수정 저장' : '담당자 결정 저장'}
                  </button>
                  {savedReview && (
                    <span className="saved-pill">
                      현재 저장됨: <b>{opinionLabel(savedReview.opinion)}</b> ({savedReview.by})
                    </span>
                  )}
                  {opinionSavedMsg && <span className="ok-msg">{opinionSavedMsg}</span>}
                </div>
              </form>
            </div>
          </article>
        </div>

        {/* 우측: D-I5 모의 의심거래 보고서 초안 & 버전 히스토리 */}
        <div className="rcol">
          <article className="rcard report-card">
            <div className="rcard-head">
              <div>
                <h2 className="serif">모의 의심거래 보고서 초안 (D-I5)</h2>
                <p className="sub-note">시행령 제7조 제1항 기재 순서 준용 · 버전별 보존 (덮어쓰기 없음)</p>
              </div>
              {versions.length === 0 ? (
                <button
                  type="button"
                  className="create-v1"
                  onClick={handleCreateV1}
                  disabled={!assistResponse.ai_assist}
                >
                  보고서 초안 v1 생성
                </button>
              ) : (
                <span className="ver-badge">
                  총 {versions.length}개 버전 · 현재 v{activeDraft?.version}
                </span>
              )}
            </div>

            {/* 불변 고지문 (INTERFACE_SPEC §4) */}
            <div className="disclaimer-box" role="note">
              <strong>고지:</strong> {activeDraft?.disclaimer ?? REPORT_DISCLAIMER}
            </div>

            {reportError && (
              <p className="msg-err" role="alert">
                {reportError}
              </p>
            )}
            {reportSuccess && (
              <p className="msg-ok" role="status">
                {reportSuccess}
              </p>
            )}

            {/* 버전 히스토리 타임라인 (오래된 순) */}
            <div className="ver-history" aria-label="보고서 버전 히스토리">
              <h3>버전 히스토리 (오래된 순)</h3>
              {versions.length === 0 ? (
                <p className="muted">
                  아직 발행된 보고서 초안이 없습니다. 아래는 미리보기이며, 담당자 결정을 저장한 뒤{' '}
                  <b>보고서 초안 v1 생성</b>을 누르면 v1이 기록됩니다.
                </p>
              ) : (
                <ol>
                  {versions.map((v) => {
                    const isViewing = activeDraft?.version === v.version
                    return (
                      <li key={v.version} className={isViewing ? 'on' : undefined}>
                        <button type="button" onClick={() => setViewingVersion(v.version)}>
                          <span className="vnum serif">v{v.version}</span>
                          <span className="vst">{STATUS_LABEL[v.status]}</span>
                          <span className="vauth">작성·편집자: {v.author}</span>
                          <span className="vrev">
                            검토자: {v.reviewer ?? '미지정'}
                          </span>
                          {v.previous_version && <span className="vprev">← v{v.previous_version}</span>}
                        </button>
                      </li>
                    )
                  })}
                </ol>
              )}
            </div>

            {/* 작성자 ≠ 검토자 명확히 표시 */}
            {activeDraft && (
              <>
                <div className="role-sep-bar">
                  <div className="role-box ai">
                    <span className="rk">작성·편집자 (Author)</span>
                    <strong className="rv">{activeDraft.author}</strong>
                  </div>
                  <div className="role-sep-arrow" aria-hidden="true">
                    ≠
                  </div>
                  <div className="role-box human">
                    <span className="rk">검토자 (Reviewer · 담당자)</span>
                    <strong className="rv">{activeDraft.reviewer ?? '미지정 (검토 대기)'}</strong>
                  </div>
                  <div className="role-box meta">
                    <span className="rk">문서 상태 · 기준 시각</span>
                    <strong className="rv">
                      {versions.length === 0 ? '미발행 미리보기' : STATUS_LABEL[activeDraft.status]} ·{' '}
                      {activeDraft.as_of.slice(0, 10)}
                    </strong>
                  </div>
                </div>

                {/* 시행령 제7조 제1항 6개 섹션 */}
                <div className="sections">
                  <section className="rsec">
                    <h4>1. 보고기관</h4>
                    <p>
                      {activeDraft.sections['1_institution'].institution_name} ·{' '}
                      {activeDraft.sections['1_institution'].department}
                    </p>
                    <small>{activeDraft.sections['1_institution'].report_type}</small>
                  </section>

                  <section className="rsec">
                    <h4>2. 거래 일자 · 장소</h4>
                    <p>
                      거래 시각: {activeDraft.sections['2_date_place'].tx_time.replace('T', ' ')} / 채널:{' '}
                      {activeDraft.sections['2_date_place'].payment_format}
                    </p>
                    <small>{activeDraft.sections['2_date_place'].channel_note}</small>
                  </section>

                  <section className="rsec">
                    <h4>3. 거래 상대방</h4>
                    <p>
                      송신 계좌 <code>{activeDraft.sections['3_counterparty'].sender}</code> → 수신 계좌{' '}
                      <code>{activeDraft.sections['3_counterparty'].receiver}</code>
                    </p>
                    {activeDraft.sections['3_counterparty'].related_accounts.length > 0 && (
                      <small>
                        연관 계좌: {activeDraft.sections['3_counterparty'].related_accounts.join(', ')}
                      </small>
                    )}
                  </section>

                  <section className="rsec">
                    <h4>4. 거래 내용</h4>
                    <p>
                      TX{activeDraft.sections['4_transaction'].tx_id}:{' '}
                      {activeDraft.sections['4_transaction'].amount_paid.toLocaleString('en-US')}{' '}
                      {activeDraft.sections['4_transaction'].payment_currency} →{' '}
                      {activeDraft.sections['4_transaction'].amount_received.toLocaleString('en-US')}{' '}
                      {activeDraft.sections['4_transaction'].receiving_currency} (환산{' '}
                      <b>{activeDraft.sections['4_transaction'].amount_usd.toLocaleString('en-US')} USD</b>)
                    </p>
                    <small>{activeDraft.sections['4_transaction'].aggregates_summary}</small>
                  </section>

                  <section className="rsec highlight">
                    <h4>5. 의심 근거</h4>
                    <div className="sb-meta">
                      <span>
                        모델 점수: <b>{activeDraft.sections['5_suspicion_basis'].model_score.toFixed(2)}</b> (일별 #
                        {activeDraft.sections['5_suspicion_basis'].rank_in_day})
                      </span>
                      <span>
                        담당자 의견:{' '}
                        {activeDraft.sections['5_suspicion_basis'].reviewer_opinion ? (
                          <b>
                            {activeDraft.sections['5_suspicion_basis'].reviewer_opinion.label} (
                            {activeDraft.sections['5_suspicion_basis'].reviewer_opinion.by})
                          </b>
                        ) : (
                          <em>아직 담당자 결정 미저장</em>
                        )}
                      </span>
                    </div>
                    <p className="narrative">{activeDraft.sections['5_suspicion_basis'].narrative}</p>
                    <ul className="sb-crit">
                      {activeDraft.sections['5_suspicion_basis'].criteria.map((c) => (
                        <li key={c.id} className={c.met === true ? 'hit' : undefined}>
                          {c.id}. {c.name}: {c.summary}
                        </li>
                      ))}
                    </ul>
                  </section>

                  <section className="rsec">
                    <h4>6. 분석 참고</h4>
                    <ul>
                      {activeDraft.sections['6_analysis_notes'].related_summary.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                    {activeDraft.sections['6_analysis_notes'].reviewer_note && (
                      <p className="rev-note">
                        <b>검토자 보완 메모:</b> {activeDraft.sections['6_analysis_notes'].reviewer_note}
                      </p>
                    )}
                  </section>
                </div>

                {/* 새 버전 저장 폼 (v1 생성 이후) */}
                {versions.length > 0 && (
                  <form className="revise-form" onSubmit={handleSaveNextVersion}>
                    <h3>
                      새 버전 저장 (현재 v{latestDraft?.version} → v{(latestDraft?.version ?? 1) + 1})
                    </h3>
                    <div className="rf-row">
                      <label>
                        {nextStatus === 'reviewed' ? '검토자 (이전 작성·편집자와 달라야 함)' : '수정(편집)자 이름'}
                        <input
                          type="text"
                          value={reviewerName}
                          onChange={(e) => setReviewerName(e.target.value)}
                          placeholder="담당자 이름"
                        />
                      </label>
                      <label>
                        버전 상태
                        <select
                          value={nextStatus}
                          onChange={(e) =>
                            setNextStatus(e.target.value as Exclude<ReportVersionStatus, 'draft'>)
                          }
                        >
                          <option value="revised">수정본 (revised)</option>
                          <option value="reviewed">검토 완료 (reviewed)</option>
                        </select>
                      </label>
                    </div>
                    <label>
                      5. 의심 근거 서술 보완
                      <textarea
                        rows={3}
                        value={narrativeEdit}
                        readOnly={reviewPreservesNarrative}
                        aria-describedby={reviewPreservesNarrative ? 'review-narrative-help' : undefined}
                        onChange={(e) => setNarrativeEdit(e.target.value)}
                      />
                      {reviewPreservesNarrative && (
                        <small id="review-narrative-help">
                          {editedNarrativeNeedsRevision
                            ? '변경한 서술은 수정본으로 먼저 저장해 주세요.'
                            : '검토 완료는 기존 서술을 유지합니다. 서술을 바꾸려면 수정본을 선택해 주세요.'}
                        </small>
                      )}
                    </label>
                    <label>
                      6. 검토자 추가 메모 (선택)
                      <input
                        type="text"
                        value={reviewerNoteEdit}
                        onChange={(e) => setReviewerNoteEdit(e.target.value)}
                        placeholder="예: 상대 계좌 후속 입출금 내역 확인 완료"
                      />
                    </label>
                    <div className="rf-actions">
                      <button type="submit" className="save-ver" disabled={editedNarrativeNeedsRevision}>
                        v{(latestDraft?.version ?? 1) + 1} 새 버전으로 보존 저장
                      </button>
                      {viewingVersion !== null && latestDraft && viewingVersion !== latestDraft.version && (
                        <span className="old-view-note">
                          현재 과거 버전 v{viewingVersion}을 열람 중입니다. 저장 시 최신 v{latestDraft.version} 기준으로
                          v{latestDraft.version + 1}이 생성됩니다.
                        </span>
                      )}
                    </div>
                  </form>
                )}
              </>
            )}
          </article>
        </div>
      </div>
    </section>
  )
}