import type { ReactNode } from 'react'
import styles from './Glass.module.css'

export function Glass({ title, detail, source, actions, tone = 'light', children }: {
  title: string
  /** 머리줄 오른쪽 끝에 두는 버튼 · 표시 */
  actions?: ReactNode
  tone?: 'light' | 'dark'
  detail?: ReactNode
  source?: string
  children: ReactNode
}) {
  return (
    <section className={styles.panel} data-tone={tone}>
      <header className={styles.header}>
        <h2>{title}</h2>
        {detail && <span>{detail}</span>}
        {source && <small className={styles.source}>{source}</small>}
        {actions && <div className={styles.actions}>{actions}</div>}
      </header>
      {children}
    </section>
  )
}
