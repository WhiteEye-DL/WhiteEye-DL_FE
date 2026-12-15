import { useEffect, useRef, useState } from 'react'
import { CRITERIA, hhmm, usd } from '../../data/sample'
import { CriterionTip } from '../../ui/CriterionTip'
import { SCORE_HELP, dayTime, formatLabel, ruleScopeNote } from '../../ui/plainText'
import type { Criterion, UnifiedCase } from '../../types'
import { FlowGraph3D } from './FlowGraph3D'
import styles from './TransactionPreview.module.css'

const ALL_CRITERIA = [1, 2, 3, 4, 5] as const satisfies readonly Criterion[]
const MARKS = ['①', '②', '③', '④', '⑤']

/** 거래 상세 — 누르면 홀로그램처럼 3D로 펼쳐지는 창 */
export function TransactionPreview({ entry, onClose, onOpenReview, reviewLockedNote, viewBank }: {
  entry: UnifiedCase
  onClose: () => void
  onOpenReview: () => void
  /** 값이 있으면 「오늘 검토에서 열기」를 끄고 이 안내를 보여 준다(BE 재생 마감 전) */
  reviewLockedNote?: string
  /** 서빙 데이터의 은행 시야(예: 070). 전체 시야면 null */
  viewBank?: string | null
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [closing, setClosing] = useState(false)
  const { candidate } = entry
  const evidence = entry.evidence.filter((transaction) => transaction.id !== candidate.id && transaction.minute <= candidate.minute)
  const transactions = [candidate, ...evidence].sort((a, b) => a.minute - b.minute || a.id.localeCompare(b.id))

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else dialog.setAttribute('open', '')
    return () => {
      if (typeof dialog.close === 'function' && dialog.open) dialog.close()
    }
  }, [])

  function close(after: () => void = onClose) {
    if (closing) return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced || typeof window.requestAnimationFrame !== 'function') return after()
    setClosing(true)
    window.setTimeout(after, 420)
  }

  return (
    <dialog className={styles.dialog} ref={ref} aria-labelledby="preview-title" data-closing={closing}
      onCancel={(event) => { event.preventDefault(); close() }}
      onClick={(event) => { if (event.target === event.currentTarget) close() }}>
      <div className={styles.holo}>
        <div className={styles.sweep} aria-hidden="true" />
        <section className={styles.space} aria-labelledby="preview-graph">
          <header className={styles.head}>
            <h2 id="preview-graph">돈의 흐름 <b>3D</b> <small>기준 거래까지 · {entry.cluster}</small></h2>
            <ul className={styles.guide}>
              <li>원은 <b>계좌</b>, 선은 <b>돈이 오간 이동</b>, 선 위 번호는 <b>시간 순서</b>예요.</li>
              <li><span className={styles.red}>빨간 선</span>이 지금 보는 거래예요.</li>
              <li>원이나 선, 아래 거래 순서를 누르면 상세가 떠요.</li>
            </ul>
          </header>
          <FlowGraph3D candidate={candidate} transactions={transactions} />
        </section>
        <section className={styles.info}>
          <button type="button" className={styles.close} onClick={() => close()} aria-label="거래 상세 닫기" autoFocus>×</button>
          <h2 id="preview-title" className={styles.money}>{usd(candidate.usd)}</h2>
          <dl className={styles.facts}>
            <div><dt>날짜 · 시각</dt><dd>{dayTime(entry.case_id, hhmm(candidate.minute))}</dd></div>
            <div><dt>보낸 계좌 → 받은 계좌</dt><dd>{candidate.from} → {candidate.to}</dd></div>
            <div><dt>순위 · 위험 점수</dt><dd title={SCORE_HELP}>{entry.rank_in_day}위 · {entry.score.toFixed(2)}</dd></div>
            <div><dt>방식</dt><dd>{formatLabel(candidate.format)}</dd></div>
          </dl>
          {entry.headline && <p className={styles.headline}>{entry.headline}</p>}
          <div className={styles.rules}>
            <h3>모의 규칙</h3>
            {entry.rule_hits.length ? (
              <ul>{entry.rule_hits.map((rule) => <li key={rule.rule_id}><strong>{rule.rule_id}</strong> {rule.reason_text}</li>)}</ul>
            ) : <p><span className={styles.red}>모델 목록에 올랐지만 모의 규칙에는 걸리지 않은 거래</span>예요.{ruleScopeNote(viewBank) && <> {ruleScopeNote(viewBank)}</>}</p>}
          </div>
          <div className={styles.criteria}>
            <h3>검토 기준</h3>
            <ul>
              {ALL_CRITERIA.map((criterion, index) => {
                const hit = entry.criteria.includes(criterion)
                return (
                  <li key={criterion} data-hit={hit}>
                    <CriterionTip id={criterion}>{MARKS[index]} {CRITERIA[criterion]}</CriterionTip>
                    <span className={styles.critBar}><i /></span>
                    <span>{hit ? '해당' : '—'}</span>
                  </li>
                )
              })}
            </ul>
          </div>
          <button type="button" className={styles.primary} disabled={!!reviewLockedNote} onClick={() => close(onOpenReview)}>오늘 검토에서 열기</button>
          {reviewLockedNote && <p className={styles.warn} role="note">{reviewLockedNote}.</p>}
          <p className={styles.warn}>고객에게 알리지 마세요. 의심거래를 검토하거나 보고한 사실은 고객에게 알리면 안 돼요.</p>
        </section>
      </div>
    </dialog>
  )
}
