import { useEffect, useRef } from 'react'
import { hhmm, usd } from '../../data/sample'
import { SCORE_HELP, dayTime, formatLabel } from '../../ui/plainText'
import type { UnifiedCase } from '../../types'
import styles from './AnomalyAlert.module.css'

/**
 * 모의 규칙에 안 걸린 검토 대상이 재생 중 들어오면 화면 가운데에 띄우는 경고 창.
 * 띄우는 동안 재생은 멈춰 있고, 담당자가 상세 보기 · 검토 · 계속 재생 중 하나를 고른다.
 */
export function AnomalyAlert({ entry, others, onDetail, onReview, onContinue, onDismiss, reviewLockedNote }: {
  entry: UnifiedCase
  others: number
  onDetail: () => void
  onReview: () => void
  /** 값이 있으면 「오늘 검토에서 열기」를 끄고 이 안내를 보여 준다(BE 재생 마감 전) */
  reviewLockedNote?: string
  onContinue: () => void
  onDismiss: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const { candidate } = entry

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal()
    else dialog.setAttribute('open', '')
    return () => {
      if (typeof dialog.close === 'function' && dialog.open) dialog.close()
    }
  }, [])

  return (
    <dialog ref={ref} className={styles.dialog} role="alertdialog" aria-labelledby="anomaly-title" aria-describedby="anomaly-desc"
      onCancel={(event) => { event.preventDefault(); onDismiss() }}>
      <div className={styles.frame}>
        <div className={styles.stripes} aria-hidden="true" />
        <header className={styles.head}>
          <span className={styles.sign} aria-hidden="true">!</span>
          <div>
            <p className={styles.kicker}>검토 대상 알림 · 재생을 멈췄어요</p>
            <h2 id="anomaly-title">모의 규칙에 안 걸린 검토 대상</h2>
          </div>
          <button type="button" className={styles.close} aria-label="경고 닫기" onClick={onDismiss}>×</button>
        </header>
        <p id="anomaly-desc" className={styles.desc}>
          규칙에는 걸리지 않았지만 모델 위험 점수가 높은 거래예요.
          <br />
          확정 판정이 아니라 먼저 볼 거래라는 뜻이에요.
        </p>
        <div className={styles.money}>{usd(candidate.usd)}</div>
        <dl className={styles.facts}>
          <div><dt>날짜 · 시각</dt><dd>{dayTime(entry.case_id, hhmm(candidate.minute))}</dd></div>
          <div><dt>보낸 계좌 → 받은 계좌</dt><dd>{candidate.from} → {candidate.to}</dd></div>
          <div><dt>순위 · 위험 점수</dt><dd title={SCORE_HELP}>{entry.rank_in_day}위 · {entry.score.toFixed(2)}</dd></div>
          <div><dt>방식</dt><dd>{formatLabel(candidate.format)}</dd></div>
        </dl>
        {entry.headline && <p className={styles.headline}>{entry.headline}</p>}
        {others > 0 && <p className={styles.more}>같이 들어온 모의 규칙 미적중 거래가 {others}건 더 있어요. 검토 대기열에서 볼 수 있어요.</p>}
        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={onDetail} autoFocus>거래 상세 보기</button>
          <button type="button" onClick={onReview} disabled={!!reviewLockedNote}>오늘 검토에서 열기</button>
          <button type="button" onClick={onContinue}>계속 재생</button>
        </div>
        {reviewLockedNote && <p className={styles.more} role="note">{reviewLockedNote}.</p>}
        <p className={styles.hint}>멈춤 경고는 위 도구줄의 「멈춤 경고」 버튼으로 끌 수 있어요.</p>
      </div>
    </dialog>
  )
}
