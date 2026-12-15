import { useCallback, useState, type FormEvent } from 'react'
import { REPORT_DISCLAIMER } from '../../data/reviewReports'
import { amountIn, money } from '../../data/sample'
import { authorLabel, criterionMark, formatLabel, plainAccounts, plainGenerated, rankScoreText } from '../../ui/plainText'
import type { ReportDraft, ReportVersionStatus } from '../../types'
import { Glass } from '../../ui/Glass'
import { ReportPrint } from './ReportPrint'
import styles from './ReportPage.module.css'

export const STATUS_LABEL: Record<ReportDraft['status'], string> = {
  draft: '초안',
  revised: '수정본',
  reviewed: '검토 완료',
}

type NextStatus = Exclude<ReportVersionStatus, 'draft'>

/** 모의 의심거래 보고서 초안 (D-I5): 고지문 · 버전 이력 · 작성자 ≠ 검토자 · 1~6절 · 새 버전 저장 */
export function ReportDraftPanel({
  versions, activeDraft, latestDraft, viewingVersion, canCreate, createHint, error, success,
  reviewerName, nextStatus, narrative, reviewerNote, narrativeLocked, narrativeNeedsRevision,
  onCreate, onView, onReviewerName, onNextStatus, onNarrative, onReviewerNote, onSubmit, live, saving = false,
}: {
  versions: readonly ReportDraft[]
  activeDraft: ReportDraft | null
  latestDraft: ReportDraft | null
  viewingVersion: number | null
  canCreate: boolean
  /** 만들 수 없을 때 이유(버튼 옆에 보여 줌) */
  createHint?: string
  error: string | null
  success: string | null
  reviewerName: string
  nextStatus: NextStatus
  narrative: string
  reviewerNote: string
  narrativeLocked: boolean
  narrativeNeedsRevision: boolean
  onCreate: () => void
  onView: (version: number) => void
  onReviewerName: (value: string) => void
  onNextStatus: (value: NextStatus) => void
  onNarrative: (value: string) => void
  onReviewerNote: (value: string) => void
  onSubmit: (event: FormEvent) => void
  /** BE 보고서일 때: 고친 이유 입력 · 읽기 상태 */
  live?: { editReason: string; onEditReason: (value: string) => void; loading: boolean; error: string | null }
  /** 저장 · 생성 요청 중이면 단추를 잠근다 */
  saving?: boolean
}) {
  const nextVersion = (latestDraft?.version ?? 1) + 1
  const [printing, setPrinting] = useState(false)
  const donePrinting = useCallback(() => setPrinting(false), [])
  const actions = versions.length === 0
    ? (
      <button type="button" className={styles.primary} onClick={onCreate} disabled={!canCreate}
        aria-describedby={!canCreate && createHint ? 'report-create-hint' : undefined}>보고서 초안 v1 생성</button>
    )
    : (
      <span className={styles.createAction}>
        <span className={styles.pill}>총 {versions.length}개 버전 · 현재 v{activeDraft?.version}</span>
        {/* 지금 보고 있는 저장 버전을 인쇄 창으로 — 대상에서 「PDF로 저장」을 고르면 파일이 된다 */}
        <button type="button" className={styles.button} disabled={!activeDraft || printing}
          title="인쇄 창이 열리면 대상에서 「PDF로 저장」을 고르세요. 설정의 「머리글과 바닥글」을 끄면 날짜 · 주소 줄이 빠져요" onClick={() => setPrinting(true)}>
          PDF로 저장 (v{activeDraft?.version})
        </button>
      </span>
    )

  return (
    <>
    {printing && activeDraft && versions.length > 0 && <ReportPrint draft={activeDraft} onDone={donePrinting} />}
    <Glass title="모의 의심거래 보고서" source="시행령 제7조 제1항 기재 순서 준용 · 버전별 보존 (덮어쓰기 없음)" actions={actions}>
      {versions.length === 0 && !canCreate && createHint && <p id="report-create-hint" className={styles.lockNote}>{createHint}</p>}
      {live?.loading && <p className={styles.muted} role="status">BE에서 보고서를 읽는 중이에요.</p>}
      {live?.error && <p className={styles.error} role="alert">보고서를 읽지 못했어요: {live.error}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {success && <p className={styles.success} role="status">{success}</p>}

      {activeDraft && (
        <>
          <div className={styles.roles}>
            <div>
              <span className={styles.label}>작성 · 편집</span>
              <strong title={activeDraft.author}>{authorLabel(activeDraft.author)}</strong>
            </div>
            <span className={styles.neq} aria-hidden="true">≠</span>
            <div data-tone="hi">
              <span className={styles.label}>검토 (담당자)</span>
              <strong>{activeDraft.reviewer ?? '미지정 (검토 대기)'}</strong>
            </div>
            <div>
              <span className={styles.label}>문서 상태 · 기준 시각</span>
              <strong>{versions.length === 0 ? '미리보기 (아직 만들지 않음)' : STATUS_LABEL[activeDraft.status]}</strong>
              <span className={styles.asOf}>{activeDraft.as_of.slice(0, 10)}</span>
            </div>
          </div>

          {live && revalidate(activeDraft) && (
            <p className={styles.help} role="note">
              담당자 서술을 고친 버전이에요. 고친 서술은 아직 다시 검증하지 않았어요.
            </p>
          )}

          <ReportSections draft={activeDraft} />

          <p className={styles.disclaimer} role="note">
            <strong>고지:</strong> {activeDraft?.disclaimer ?? REPORT_DISCLAIMER}
          </p>

          <section aria-label="보고서 버전 히스토리">
            <h3 className={styles.subhead}>버전 기록 <small className={styles.note}>오래된 순</small></h3>
            {versions.length === 0 ? (
              <p className={styles.muted}>
                아직 만든 보고서 초안이 없습니다. 위 내용은 미리보기이며, 담당자 결정을 저장한 뒤{' '}
                <b>보고서 초안 v1 생성</b>을 누르면 v1이 기록됩니다.
              </p>
            ) : (
              <ol className={styles.versions}>
                {versions.map((v) => (
                  <li key={v.version}>
                    <button type="button" aria-current={activeDraft?.version === v.version ? 'true' : undefined}
                      onClick={() => onView(v.version)}>
                      <span className={styles.vnum}>v{v.version}</span>
                      <span>{STATUS_LABEL[v.status]}</span>
                      <span className={styles.note}>작성·편집자: {authorLabel(v.author)}</span>
                      <span className={styles.note}>검토자: {v.reviewer ?? '미지정'}</span>
                      {v.previous_version && <span className={styles.note}>← v{v.previous_version}</span>}
                      {editReasonOf(v) && <span className={styles.note}>고친 이유: {editReasonOf(v)}</span>}
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {versions.length > 0 && (
            <form className={styles.revise} onSubmit={onSubmit}>
              <h3 className={styles.subhead}>새 버전 저장 (현재 v{latestDraft?.version} → v{nextVersion})</h3>
              <div className={styles.split}>
                <label className={styles.field}>
                  <span>{nextStatus === 'reviewed' ? '검토자 (이전 작성·편집자와 달라야 함)' : '수정(편집)자 이름'}</span>
                  <input type="text" value={reviewerName} onChange={(e) => onReviewerName(e.target.value)} placeholder="담당자 이름" />
                </label>
                <label className={styles.field}>
                  <span>버전 상태</span>
                  <select value={nextStatus} onChange={(e) => onNextStatus(e.target.value as NextStatus)}>
                    <option value="revised">수정본</option>
                    <option value="reviewed">검토 완료</option>
                  </select>
                </label>
              </div>
              <label className={styles.field}>
                <span>{live ? '5. 담당자 서술 (자동으로 만든 서술은 고칠 수 없어요)' : '5. 의심 근거 서술 보완'}</span>
                <textarea rows={3} value={narrative} readOnly={narrativeLocked}
                  aria-describedby={narrativeLocked ? 'review-narrative-help' : undefined}
                  onChange={(e) => onNarrative(e.target.value)} />
                {narrativeLocked && (
                  <small id="review-narrative-help" className={styles.help}>
                    {narrativeNeedsRevision
                      ? '변경한 서술은 수정본으로 먼저 저장해 주세요.'
                      : '검토 완료는 기존 서술을 유지합니다. 서술을 바꾸려면 수정본을 선택해 주세요.'}
                  </small>
                )}
              </label>
              <label className={styles.field}>
                <span>6. 검토자 추가 메모 (선택)</span>
                <input type="text" value={reviewerNote} onChange={(e) => onReviewerNote(e.target.value)}
                  placeholder="예: 상대 계좌 후속 입출금 내역 확인 완료" />
              </label>
              {live && (
                <label className={styles.field}>
                  <span>고친 이유 (서술 · 메모를 바꿨을 때 필수)</span>
                  <input type="text" value={live.editReason} onChange={(e) => live.onEditReason(e.target.value)}
                    placeholder="예: 상대 계좌의 이후 송금 내역을 확인해 서술을 보탬" />
                </label>
              )}
              <div className={styles.foot}>
                <button type="submit" className={styles.primary} disabled={narrativeNeedsRevision || saving}>
                  {saving ? '저장하는 중…' : `v${nextVersion} 새 버전으로 보존 저장`}
                </button>
                {viewingVersion !== null && latestDraft && viewingVersion !== latestDraft.version && (
                  <span className={styles.muted}>
                    현재 과거 버전 v{viewingVersion}을 열람 중입니다. 저장 시 최신 v{latestDraft.version} 기준으로
                    v{latestDraft.version + 1}이 생성됩니다.
                  </span>
                )}
              </div>
            </form>
          )}
        </>
      )}
    </Glass>
    </>
  )
}

/** 시행령 제7조 제1항 6개 절 */
export function ReportSections({ draft }: { draft: ReportDraft }) {
  const s = draft.sections
  const basis = s['5_suspicion_basis']
  return (
    <div className={styles.sections}>
      <section>
        <h4>1. 보고기관</h4>
        <p>{s['1_institution'].institution_name} · {s['1_institution'].department}</p>
        <small>{s['1_institution'].report_type}</small>
      </section>
      <section>
        <h4>2. 거래 일자 · 장소</h4>
        <p>거래 시각: {s['2_date_place'].tx_time.replace('T', ' ')} / 지급 방식: {formatLabel(s['2_date_place'].payment_format)}</p>
        <small>{s['2_date_place'].channel_note}</small>
      </section>
      <section>
        <h4>3. 거래 상대방</h4>
        <p>
          보낸 계좌 {plainAccounts(s['3_counterparty'].sender)} → 받은 계좌 {plainAccounts(s['3_counterparty'].receiver)}
        </p>
        {s['3_counterparty'].related_accounts.length > 0 && (
          <small>연관 계좌: {s['3_counterparty'].related_accounts.map(plainAccounts).join(', ')}</small>
        )}
      </section>
      <section>
        <h4>4. 거래 내용</h4>
        <p>
          거래 {s['4_transaction'].tx_id}: {amountIn(s['4_transaction'].amount_paid, s['4_transaction'].payment_currency)}{' '}
          {s['4_transaction'].payment_currency} → {amountIn(s['4_transaction'].amount_received, s['4_transaction'].receiving_currency)}{' '}
          {s['4_transaction'].receiving_currency} (환산 <b>{money(s['4_transaction'].amount_usd)}달러</b>)
        </p>
        <small>{s['4_transaction'].aggregates_summary}</small>
      </section>
      <section data-tone="hi">
        <h4>5. 의심 근거</h4>
        <div className={styles.basisMeta}>
          <span>그날 위험 순위: <b>{rankScoreText(basis.rank_in_day, basis.model_score).rank}</b> ({rankScoreText(basis.rank_in_day, basis.model_score).score})</span>
          <span>
            담당자 의견:{' '}
            {basis.reviewer_opinion
              ? <b>{basis.reviewer_opinion.label} ({basis.reviewer_opinion.by})</b>
              : <em>아직 담당자 결정 미저장</em>}
          </span>
        </div>
        <p className={styles.narrative}>{plainGenerated(basis.narrative)}</p>
        <ul className={styles.basisCriteria}>
          {basis.criteria.map((c) => (
            <li key={c.id} data-state={c.met === true ? 'met' : undefined}>{criterionMark(c.id)} {c.name}: {c.summary}</li>
          ))}
        </ul>
      </section>
      <section>
        <h4>6. 분석 참고</h4>
        <ul className={styles.plain}>{s['6_analysis_notes'].related_summary.map((line, i) => <li key={i}>{plainAccounts(line)}</li>)}</ul>
        {s['6_analysis_notes'].missing_info.length > 0 && (
          <>
            <small>데이터로 알 수 없는 것</small>
            <ul className={styles.plain}>{s['6_analysis_notes'].missing_info.map((line, i) => <li key={i}>{line}</li>)}</ul>
          </>
        )}
        {s['6_analysis_notes'].reviewer_note && (
          <p className={styles.reviewerNote}><b>검토자 보완 메모:</b> {s['6_analysis_notes'].reviewer_note}</p>
        )}
      </section>
    </div>
  )
}

/** BE 보고서 버전에만 있는 값 (화면 기록 버전에는 없음) */
function editReasonOf(draft: ReportDraft): string | null {
  return (draft as ReportDraft & { edit_reason?: string | null }).edit_reason ?? null
}

function revalidate(draft: ReportDraft): boolean {
  return (draft as ReportDraft & { validation_state?: string }).validation_state === 'needs_revalidation'
}
