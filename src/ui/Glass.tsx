import type { ReactNode } from 'react'
import styles from './Glass.module.css'

export function Glass({ title, detail, source, tone = 'light', children }: {
  title: string
  tone?: 'light' | 'dark'
  detail?: string
  source?: string
  children: ReactNode
}) {
  return (
    <section className={styles.panel + (tone === 'light' ? ' we-light' : '')} data-tone={tone}>
      <header className={styles.header}>
        <h2>{title}</h2>
        {detail && <span>{detail}</span>}
        {source && <small className={styles.source}>{source}</small>}
      </header>
      {children}
    </section>
  )
}
