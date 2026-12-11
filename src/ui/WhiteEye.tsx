import styles from './WhiteEye.module.css'

export function EyeMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 34 20" fill="none" aria-hidden="true">
      <g className={styles.lid}>
        <path d="M1 10C5 3.5 10.5 1 17 1s12 2.5 16 9c-4 6.5-9.5 9-16 9S5 16.5 1 10Z" stroke="currentColor" strokeWidth="1.4" />
        <path className={styles.iris} d="M7 10c2.8-3.4 6-5 10-5s7.2 1.6 10 5c-2.8 3.4-6 5-10 5s-7.2-1.6-10-5Z" fill="currentColor" />
      </g>
    </svg>
  )
}
