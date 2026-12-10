import { useEffect, useRef } from 'react'
import BrushFlow from '../../components/BrushFlow'
import { hhmm, usd } from '../../data/sample'
import type { UnifiedCase } from '../../types'
import styles from './TransactionPreview.module.css'

export function TransactionPreview({ entry, onClose, onOpenReview }: {
  entry: UnifiedCase
  onClose: () => void
  onOpenReview: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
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

  return (
    <dialog className={styles.dialog} ref={ref} aria-labelledby="preview-title"
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className={styles.layout}>
        <section className={styles.graph} aria-labelledby="preview-graph">
          <header className={styles.head}>
            <h2 id="preview-graph">거래 흐름 <small>기준 거래까지</small></h2>
            <ul className={styles.legend} aria-label="그래프 범례">
              <li data-symbol="account">계좌</li><li data-symbol="related">관련 거래</li><li data-symbol="target">기준 거래</li>
            </ul>
          </header>
          <BrushFlow candidate={candidate} evidence={evidence} instant />
          <div className={styles.sequence}>
            <h3>거래 순서</h3>
            <ol>
              {transactions.map((transaction) => (
                <li key={transaction.id} data-target={transaction.id === candidate.id}>
                  <time>{hhmm(transaction.minute)}</time><span>{transaction.from} → {transaction.to}</span>
                  <strong>{usd(transaction.usd)}</strong>
                </li>
              ))}
            </ol>
          </div>
        </section>
        <section className={styles.info}>
          <button type="button" className={styles.close} onClick={onClose} aria-label="거래 상세 닫기" autoFocus>×</button>
          <h2 id="preview-title">{usd(candidate.usd)}</h2>
          <dl>
            <div><dt>시각</dt><dd>{hhmm(candidate.minute)}</dd></div>
            <div><dt>보낸 계좌 → 받은 계좌</dt><dd>{candidate.from} → {candidate.to}</dd></div>
            <div><dt>위험 점수</dt><dd>{entry.score.toFixed(2)}</dd></div>
            <div><dt>방식</dt><dd>{candidate.format}</dd></div>
          </dl>
          <div className={styles.rules}>
            <h3>모의 규칙</h3>
            {entry.rule_hits.length ? (
              <ul>{entry.rule_hits.map((rule) => <li key={rule.rule_id}><strong>{rule.rule_id}</strong> {rule.reason_text}</li>)}</ul>
            ) : <p>해당 없음 · AI만</p>}
          </div>
          <button type="button" className={styles.primary} onClick={onOpenReview}>오늘 검토에서 열기</button>
        </section>
      </div>
    </dialog>
  )
}
