import { useEffect, useRef, useState } from 'react'
import { hhmm, usd } from '../../data/sample'
import type { ToastAlert } from './AlertToasts'
import styles from './AlertInbox.module.css'

/** 경보함 한 줄 — 알림 칸 경보에 규칙 번호와 확인 여부를 더한 것 */
export type InboxAlert = ToastAlert & { ruleIds: string; acknowledged: boolean }

type Filter = 'all' | 'ai' | 'rule'
type Sort = 'latest' | 'score'

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'ai', label: 'AI만 찾은 거래' },
  { value: 'rule', label: '규칙 적중' },
]
const CLOSE_MS = 220

const SORTS: { value: Sort; label: string }[] = [
  { value: 'latest', label: '최신 순' },
  { value: 'score', label: '위험 점수 순' },
]

/**
 * 경보함 — 이번 재생에서 들어온 경보 전체를 오른쪽 서랍으로 보여 준다.
 * 알림 칸 카드는 몇 초 뒤 사라지니 놓친 경보는 여기서 다시 본다. 재생은 멈추지 않는다.
 * 확인한 경보는 흐리게 남긴다(지우지 않음).
 */
export function AlertInbox({ items, onClose, onDetail, onReview, onClearAll, reviewLockedNote, notice, closed }: {
  items: readonly InboxAlert[]
  onClose: () => void
  onDetail: (id: string) => void
  onReview: (id: string) => void
  onClearAll: () => void
  reviewLockedNote?: string
  notice?: string
  closed: boolean
}) {
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('latest')
  const closeButton = useRef<HTMLButtonElement>(null)
  const [closing, setClosing] = useState(false)
  /** 닫을 때 서랍이 오른쪽으로 빠져나간 뒤 없앤다(움직임 줄이기 설정 · 테스트 환경은 바로) */
  function close() {
    if (closing) return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced || typeof window.matchMedia !== 'function') return onClose()
    setClosing(true)
    window.setTimeout(onClose, CLOSE_MS)
  }
  const closeRef = useRef(close)
  closeRef.current = close

  // 열 때 포커스를 서랍 안으로
  useEffect(() => { closeButton.current?.focus() }, [])

  // Esc로 닫기 — 거래 상세 창(모달 dialog)이 떠 있으면 그 창이 먼저 닫히게 둔다
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (document.querySelector('dialog[open]')) return
      event.preventDefault()
      closeRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const aiCount = items.filter((item) => item.aiOnly).length
  const pending = items.filter((item) => !item.acknowledged).length
  const counts: Record<Filter, number> = { all: items.length, ai: aiCount, rule: items.length - aiCount }
  const rows = items
    .filter((item) => filter === 'all' || (filter === 'ai' ? item.aiOnly : !item.aiOnly))
    .sort(sort === 'latest'
      ? (a, b) => b.minute - a.minute || b.score - a.score
      : (a, b) => b.score - a.score || b.minute - a.minute)

  return (
    <div className={styles.layer} data-closing={closing}>
      <div className={styles.backdrop} data-testid="alert-inbox-backdrop" aria-hidden="true" onClick={close} />
      <div className={styles.drawer} role="dialog" aria-modal="false" aria-labelledby="alert-inbox-title"
        id="alert-inbox">
        <header className={styles.head}>
          <div>
            <h2 id="alert-inbox-title">경보함</h2>
            <p>
              이번 재생 경보 <b>{items.length.toLocaleString('ko-KR')}</b>건 · 확인 안 함 <b>{pending.toLocaleString('ko-KR')}</b>건
              {' · '}{closed ? '마감됐어요' : '재생은 계속돼요'}
            </p>
          </div>
          <button ref={closeButton} type="button" className={styles.close} aria-label="경보함 닫기" onClick={close}>×</button>
        </header>

        <div className={styles.tools}>
          <div className={styles.segment} role="radiogroup" aria-label="경보 종류">
            {FILTERS.map((entry) => (
              <button key={entry.value} type="button" role="radio" aria-checked={filter === entry.value}
                data-tone={entry.value === 'ai' ? 'risk' : undefined} onClick={() => setFilter(entry.value)}>
                {entry.label} <small>{counts[entry.value].toLocaleString('ko-KR')}</small>
              </button>
            ))}
          </div>
          <div className={styles.segment} role="radiogroup" aria-label="정렬">
            {SORTS.map((entry) => (
              <button key={entry.value} type="button" role="radio" aria-checked={sort === entry.value}
                onClick={() => setSort(entry.value)}>{entry.label}</button>
            ))}
          </div>
        </div>

        {(notice || reviewLockedNote) && (
          <p className={styles.note} role="status">{notice ?? reviewLockedNote}</p>
        )}

        {rows.length > 0 ? (
          <ol className={styles.list} aria-label="경보 목록">
            {rows.map((item, index) => (
              <li key={item.id} style={{ '--i': Math.min(index, 12) } as React.CSSProperties} className={styles.row} data-tone={item.aiOnly ? 'risk' : 'accent'}
                data-acknowledged={item.acknowledged}
                aria-label={`${hhmm(item.minute)} ${item.aiOnly ? 'AI만 찾은 거래' : '규칙 적중'} ${usd(item.amount)}${item.acknowledged ? ' 확인함' : ''}`}>
                <div className={styles.kind}>
                  <b>{item.aiOnly ? 'AI만 찾은 거래' : '규칙 적중'}</b>
                  {item.acknowledged && <span className={styles.ack}>확인함</span>}
                </div>
                <dl className={styles.facts}>
                  <div><dt>시각</dt><dd>{hhmm(item.minute)}</dd></div>
                  <div><dt>금액</dt><dd>{usd(item.amount)}</dd></div>
                  <div><dt>점수</dt><dd>{item.score.toFixed(2)}</dd></div>
                  <div><dt>규칙</dt><dd>{item.ruleIds || '—'}</dd></div>
                </dl>
                <div className={styles.actions}>
                  <button type="button" onClick={() => onDetail(item.id)}>거래 상세</button>
                  <button type="button" disabled={!!reviewLockedNote} title={reviewLockedNote} onClick={() => onReview(item.id)}>
                    {reviewLockedNote ? '마감 뒤 검토' : '검토'}
                  </button>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className={styles.empty}>{items.length ? '이 종류의 경보는 아직 없어요.' : '아직 들어온 경보가 없어요.'}</p>
        )}

        <footer className={styles.foot}>
          <button type="button" disabled={pending === 0} onClick={onClearAll}>모두 확인</button>
          <span>확인한 경보도 흐리게 남아요</span>
        </footer>
      </div>
    </div>
  )
}
