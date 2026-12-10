import { useId } from 'react'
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

export function WhiteEyeBackground({ dim = false }: { dim?: boolean }) {
  const iris = useId()
  const glint = useId()
  return (
    <div className={styles.background} data-dim={dim} aria-hidden="true">
      <div className={styles.indigo} />
      <div className={styles.silver} />
      <svg className={styles.eye} viewBox="0 0 1000 560" fill="none">
        <defs>
          <radialGradient id={iris} r="60%">
            <stop stopColor="#fff" stopOpacity=".22" />
            <stop offset=".55" stopColor="#e6eaf2" stopOpacity=".07" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={glint}>
            <stop stopColor="#fff" stopOpacity=".17" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
        </defs>
        <path d="M20 280C150 90 320 20 500 20s350 70 480 260C850 470 680 540 500 540S150 470 20 280Z" stroke="white" strokeOpacity=".09" strokeWidth="2" />
        <path className={styles.breath} d="M150 280C250 160 370 110 500 110s250 50 350 170C750 400 630 450 500 450S250 400 150 280Z" fill={'url(#' + iris + ')'} stroke="white" strokeOpacity=".13" strokeWidth="1.5" />
        <path className={styles.veins} d="M150 280c-40-30-70-40-120-38M160 262c-30-60-60-90-110-110M168 300c-30 40-60 70-108 86M850 280c40-30 70-40 120-38M840 262c30-60 60-90 110-110M832 300c30 40 60 70 108 86M380 128c-20-40-30-70-26-110M620 128c20-40 30-70 26-110" />
        <ellipse className={styles.glint} cx="500" cy="280" rx="140" ry="90" fill={'url(#' + glint + ')'} />
      </svg>
      <div className={styles.vignette} />
      <div className={styles.grain} />
    </div>
  )
}
