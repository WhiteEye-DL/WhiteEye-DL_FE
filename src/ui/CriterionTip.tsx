import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CRITERIA, CRITERIA_HELP } from '../data/sample'
import type { Criterion } from '../types'
import { criterionMark } from './plainText'
import styles from './CriterionTip.module.css'

/**
 * 검토 기준 ①~⑤에 마우스를 올리거나(키보드는 Tab으로 닿으면) 판정 조건 풍선을 띄운다.
 * 패널이 스크롤 칸이라 풍선이 잘리지 않게 셸(색 토큰이 걸린 .whiteeye-dark)에 고정 위치로 그리고,
 * 화면 가장자리에서는 안쪽으로 붙인다.
 */
export function CriterionTip({ id, note, className, children }: {
  id: Criterion
  /** 이 거래의 값(예: 「받는 계좌 4곳」). 풍선 맨 아래에 붙인다 */
  note?: string
  className?: string
  children: ReactNode
}) {
  const tipId = useId()
  const anchor = useRef<HTMLSpanElement>(null)
  const bubble = useRef<HTMLSpanElement>(null)
  const [host, setHost] = useState<HTMLElement | null>(null)
  const open = host !== null
  const [pos, setPos] = useState<{ left: number; top: number; below: boolean } | null>(null)

  useLayoutEffect(() => {
    if (!open || !anchor.current || !bubble.current) return
    const a = anchor.current.getBoundingClientRect()
    const b = bubble.current.getBoundingClientRect()
    const gap = 8
    const below = a.top - b.height - gap < 8
    const left = Math.min(Math.max(8, a.left + a.width / 2 - b.width / 2), window.innerWidth - b.width - 8)
    setPos({ left, top: below ? a.bottom + gap : a.top - b.height - gap, below })
  }, [open])

  useLayoutEffect(() => {
    if (!open) return
    const close = () => setHost(null)
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close() }
    window.addEventListener('scroll', close, true)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('keydown', onKey) }
  }, [open])

  const show = () => {
    setPos(null)
    setHost(anchor.current?.closest<HTMLElement>('.whiteeye-dark') ?? document.body)
  }
  const hide = () => setHost(null)

  return (
    <>
    <span ref={anchor} className={[styles.anchor, className].filter(Boolean).join(' ')} tabIndex={0}
      aria-describedby={tipId} onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
      {children}
      {host && createPortal(
        <span ref={bubble} className={styles.bubble} aria-hidden="true" data-below={pos?.below || undefined}
          style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0 }}>
          <strong>{criterionMark(id)} {CRITERIA[id]}</strong>
          <span>{CRITERIA_HELP[id]}</span>
          {note && <em>이 거래: {note}</em>}
        </span>,
        host,
      )}
    </span>
    {/* 화면 읽기 프로그램은 풍선을 열지 않아도 이 설명을 읽는다(hidden이어도 aria-describedby로 읽힘) */}
    <span id={tipId} hidden>{CRITERIA_HELP[id]}{note ? ` 이 거래: ${note}` : ''}</span>
    </>
  )
}
