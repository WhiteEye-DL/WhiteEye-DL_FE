import { OPINIONS } from '../data/sample'
import type { Opinion } from '../types'
import styles from './DecisionStamp.module.css'

/** 가운데 기호 — 한자 대신 HUD 톤에 맞는 단순 기호(데이터 파일의 mark는 목록용으로 그대로 둔다) */
const SYMBOL: Record<Opinion, string> = {
  priority_report: '!',
  investigate: '?',
  exclude: '–',
}

const TONE: Record<Opinion, 'risk' | 'accent' | 'mute'> = {
  priority_report: 'risk',
  investigate: 'accent',
  exclude: 'mute',
}

/**
 * 담당자 결정 각인 — 「어둠 속 흰 눈」 HUD 톤의 판정 표시.
 * 저장이 성공했을 때만 animate로 「쾅」 내려앉고(빛 고리가 퍼짐), 평소에는 지금 저장된 결정을 조용히 보여 준다.
 * 빨강은 위험(우선 보고 검토)에만, 추가 조사는 청록, 제외는 회색.
 */
export function DecisionStamp({ opinion, by, animate = false, size = 'md' }: {
  opinion: Opinion
  by?: string
  animate?: boolean
  size?: 'sm' | 'md'
}) {
  const o = OPINIONS.find((x) => x.value === opinion)
  if (!o) return null
  return (
    <span className={styles.stamp} data-tone={TONE[opinion]} data-animate={animate || undefined} data-size={size}
      role="img" aria-label={`담당자 결정: ${o.label}${by ? ` (${by})` : ''}`}>
      <span className={styles.ring} aria-hidden="true" />
      <span className={styles.mark} aria-hidden="true">{SYMBOL[opinion]}</span>
      <span className={styles.text} aria-hidden="true">
        <b>{o.label}</b>
        {by && <small>{by}</small>}
      </span>
    </span>
  )
}
