import { useId, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { hhmm, usd } from '../../data/sample'
import { Glass } from '../../ui/Glass'
import { EyeMark } from '../../ui/WhiteEye'
import type { ReplayRowView } from './replayRows'
import styles from './Radar.module.css'

const DAY = 1440
const RIM = 166
const clockLabels = [
  { text: '0시', x: 0, y: -182 },
  { text: '6시', x: 184, y: 4 },
  { text: '12시', x: 0, y: 188 },
  { text: '18시', x: -184, y: 4 },
]

function azimuth(minute: number) {
  return minute / DAY * 360 - 90
}

function sector(degrees: number) {
  const a = degrees * Math.PI / 180
  return 'M0 0 H' + RIM + ' A' + RIM + ' ' + RIM + ' 0 0 0 ' + RIM * Math.cos(a) + ' ' + (-RIM * Math.sin(a)) + ' Z'
}

export function Radar({ cases, alerts, reviewed, alertIds, minute, playing, onPick, summary }: {
  cases: readonly ReplayRowView[]
  alerts: readonly ReplayRowView[]
  reviewed: ReadonlySet<string>
  alertIds: ReadonlySet<string>
  minute: number
  playing: boolean
  onPick: (entryId: string) => void
  summary: ReactNode
}) {
  const clipId = useId()
  const beamId = useId()
  const [hover, setHover] = useState<ReplayRowView | null>(null)
  const visibleAngle = minute / DAY * 360
  const marks = [
    ...alerts.map((row) => ({ row, radius: 165, kind: 'outside' })),
    ...cases.map((row) => ({
      row,
      radius: row.score === null ? 155 : 108 - Math.atan((row.score - 2) / 1.5) * 41,
      kind: reviewed.has(row.case_id) ? 'done' : row.rule_hits.length ? 'rule' : 'ai',
    })),
  ]
  const active = hover && marks.find(({ row }) => row.id === hover.id)?.row
  const rules = active?.rule_hits.map((rule) => rule.rule_id + (rule.reason_text ? ' ' + rule.reason_text : '')).join(' · ')

  return (
    <Glass tone="dark" title="레이더" detail={cases.length.toLocaleString('ko-KR') + '건 · 선택하면 거래를 열어요'}>
      <div className={styles.container}>
        <div className={styles.body}>
          <div className={styles.plot}>
            <div className={styles.radar} aria-label="처리한 거래와 검토 목록의 흐름">
              <svg className={styles.dial} viewBox="-200 -200 400 400" aria-hidden="true">
                <defs>
                  <clipPath id={clipId}><path d={sector(Math.min(45, visibleAngle))} /></clipPath>
                  <linearGradient id={beamId}>
                    <stop offset="0" stopColor="#edf7ff" stopOpacity="0" />
                    <stop offset="1" stopColor="#edf7ff" stopOpacity=".33" />
                  </linearGradient>
                </defs>
                {[48, 87, 126, RIM].map((r) => <circle key={r} className={styles.ring} r={r} />)}
                <path className={styles.axis} d="M-166 0H166M0 -166V166" />
                {clockLabels.map((label) => <text key={label.text} x={label.x} y={label.y} textAnchor="middle" className={styles.tick}>{label.text}</text>)}
                {minute < DAY && (
                  <g className={styles.sweep} transform={'rotate(' + azimuth(minute) + ')'}>
                    {playing && minute > 0 && (
                      <g clipPath={'url(#' + clipId + ')'}>
                        <g className={styles.beam} style={{ '--beam-start': -Math.min(33, visibleAngle) + 'deg' } as CSSProperties}>
                          <path d={sector(12)} fill={'url(#' + beamId + ')'} />
                          <path d={'M0 0H' + RIM} stroke="#e4f5ff" strokeOpacity=".7" />
                        </g>
                      </g>
                    )}
                    <path className={styles.now} d={'M0 0H' + RIM} />
                  </g>
                )}
                <circle className={styles.center} r="39" />
              </svg>
              <EyeMark className={styles.eye} />
              {marks.map(({ row, radius, kind }) => {
                const a = azimuth(row.candidate.minute) * Math.PI / 180
                return (
                  <button type="button" key={row.id} className={styles.point} data-kind={kind} data-arrived={alertIds.has(row.id)}
                    style={{ left: (50 + Math.cos(a) * radius / 4) + '%', top: (50 + Math.sin(a) * radius / 4) + '%' }}
                    aria-label={row.name + (kind === 'outside' ? ' 규칙 경보 열기' : ' 오늘 검토 열기')}
                    title={kind === 'outside' ? row.rule_hits.map(({ rule_id }) => rule_id).join(', ') : undefined}
                    onPointerEnter={() => setHover(row)}
                    onPointerLeave={(event) => { if (!event.currentTarget.matches(':focus-visible')) setHover(null) }}
                    onFocus={(event) => { if (event.currentTarget.matches(':focus-visible')) setHover(row) }}
                    onBlur={() => setHover(null)}
                    onClick={() => { setHover(null); onPick(row.id) }} />
                )
              })}
            </div>
            <div className={styles.legend}>
              <span data-kind="ai">AI만 찾은 거래</span><span data-kind="rule">규칙도 적중</span>
              <span data-kind="done">검토 끝</span><span data-kind="outside">목록 밖 규칙 경보</span>
            </div>
            <p className={styles.readout}>
              {active ? [
                hhmm(active.candidate.minute), usd(active.candidate.usd),
                active.score === null ? '점수 없음' : '점수 ' + active.score.toFixed(2),
                rules || 'AI만 찾은 거래',
                reviewed.has(active.case_id) ? '검토 끝' : '',
              ].filter(Boolean).join(' · ') : '각도는 거래 시각, 중심에 가까울수록 높은 위험 점수'}
            </p>
          </div>
          {summary}
        </div>
      </div>
    </Glass>
  )
}
