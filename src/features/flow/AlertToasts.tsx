import { useEffect, useRef, useState } from 'react'
import { hhmm, usd } from '../../data/sample'
import styles from './AlertToasts.module.css'

export type ToastAlert = { id: string; minute: number; amount: number; score: number; aiOnly: boolean }

const SHOW_MS = 6000
const MAX = 3

/**
 * 재생을 멈추지 않는 경보 알림 칸. 새 경보가 오른쪽 아래에 몇 초씩 쌓였다가 사라지고,
 * 사라진 경보는 「새 검토 경보 N건」 숫자에 남는다(검토 목록은 마감 때 확정).
 */
export function AlertToasts({ alerts, onDetail, onReview, onClearAll, reviewLockedNote, notice }: {
  alerts: readonly ToastAlert[]
  onDetail: (id: string) => void
  onReview: (id: string) => void
  onClearAll: () => void
  /** 값이 있으면 「검토」를 끄고 이 안내를 보여 준다(BE 재생 마감 전) */
  reviewLockedNote?: string
  /** 방금 누른 거래를 열 수 없을 때 이유 */
  notice?: string
}) {
  const [shown, setShown] = useState<string[]>([])
  const announced = useRef(new Set<string>())
  const timers = useRef(new Map<string, number>())

  useEffect(() => {
    const current = new Set(alerts.map((alert) => alert.id))
    // 목록에서 빠진(확인한) 경보는 알림 칸에서도 뺀다
    setShown((list) => list.filter((id) => current.has(id)))
    const fresh = alerts.filter((alert) => !announced.current.has(alert.id))
    if (!fresh.length) return
    fresh.forEach((alert) => {
      announced.current.add(alert.id)
      timers.current.set(alert.id, window.setTimeout(() => {
        timers.current.delete(alert.id)
        setShown((list) => list.filter((id) => id !== alert.id))
      }, SHOW_MS))
    })
    // 새로 온 것이 위로, 최대 3장
    setShown((list) => [...fresh.map((alert) => alert.id).reverse(), ...list].slice(0, MAX))
  }, [alerts])

  useEffect(() => {
    const map = timers.current
    return () => map.forEach((timer) => window.clearTimeout(timer))
  }, [])

  // 다시 불러와 경보가 다 비면 이미 띄운 목록도 비워 다시 알릴 수 있게 한다
  useEffect(() => {
    if (alerts.length === 0) announced.current.clear()
  }, [alerts.length])

  if (alerts.length === 0) return null
  const byId = new Map(alerts.map((alert) => [alert.id, alert]))
  const cards = shown.map((id) => byId.get(id)).filter((alert): alert is ToastAlert => !!alert)
  const aiCount = alerts.filter((alert) => alert.aiOnly).length

  return (
    <aside className={styles.stack} aria-label="새 검토 경보">
      <div className={styles.head} role="status">
        <strong>새 검토 경보 {alerts.length.toLocaleString('ko-KR')}건</strong>
        {aiCount > 0 && <span data-tone="risk">AI만 찾은 거래 {aiCount.toLocaleString('ko-KR')}건</span>}
        <span>재생은 계속돼요 · 검토 목록은 24시 마감 때 확정돼요</span>
        {notice && <span className={styles.notice}>{notice}</span>}
        <button type="button" className={styles.close} aria-label="새 경보 모두 확인" onClick={onClearAll}>×</button>
      </div>
      {cards.map((alert) => (
        <article key={alert.id} className={styles.card} data-tone={alert.aiOnly ? 'risk' : 'accent'}
          aria-label={`${hhmm(alert.minute)} ${alert.aiOnly ? 'AI만 찾은 거래' : '모의 규칙 적중'} ${usd(alert.amount)}`}>
          <span className={styles.bar} aria-hidden="true" style={{ animationDuration: `${SHOW_MS}ms` }} />
          <p className={styles.line}>
            <b>{alert.aiOnly ? 'AI만 찾은 거래' : '모의 규칙 적중'}</b>
            <span>{hhmm(alert.minute)} · {usd(alert.amount)} · 점수 {alert.score.toFixed(2)}</span>
          </p>
          <div className={styles.actions}>
            <button type="button" onClick={() => onDetail(alert.id)}>거래 상세</button>
            <button type="button" disabled={!!reviewLockedNote} title={reviewLockedNote} onClick={() => onReview(alert.id)}>
              {reviewLockedNote ? '마감 뒤 검토' : '검토'}
            </button>
          </div>
        </article>
      ))}
    </aside>
  )
}
