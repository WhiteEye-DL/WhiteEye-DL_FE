import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import { hhmm, usd } from '../../data/sample'
import { Glass } from '../../ui/Glass'
import { Byakugan } from '../../ui/Byakugan'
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

const hourTicks = Array.from({ length: 24 }, (_, h) => {
  const a = (h / 24 * 360 - 90) * Math.PI / 180
  const outer = h % 6 ? RIM + 7 : RIM + 13
  return { h, x1: Math.cos(a) * (RIM + 2), y1: Math.sin(a) * (RIM + 2), x2: Math.cos(a) * outer, y2: Math.sin(a) * outer }
})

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
  const beamId = useId()
  const [hover, setHover] = useState<ReplayRowView | null>(null)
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
            <div className={styles.radar} data-radar aria-label="처리한 거래와 검토 목록의 흐름">
              <svg className={styles.dial} viewBox="-200 -200 400 400" aria-hidden="true">
                <defs>
                  <linearGradient id={beamId} x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" style={{ stopColor: 'var(--we-sweep)' }} stopOpacity="0" />
                    <stop offset="1" style={{ stopColor: 'var(--we-sweep)' }} stopOpacity=".32" />
                  </linearGradient>
                </defs>
                {[48, 87, 126, RIM].map((r) => <circle key={r} className={r === 48 ? styles.ringTop : styles.ring} r={r} />)}
                {hourTicks.map((t) => <line key={t.h} className={styles.hourTick} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} />)}
                <path className={styles.axis} d="M-166 0H166M0 -166V166" />
                {clockLabels.map((label) => <text key={label.text} x={label.x} y={label.y} textAnchor="middle" className={styles.tick}>{label.text}</text>)}
                {/* 계속 도는 탐색 빛 — 재생 중일 때만 */}
                {playing && (
                  <g className={styles.beam} aria-hidden="true">
                    <path d={sector(28)} fill={'url(#' + beamId + ')'} />
                    <path d={'M0 0H' + RIM} style={{ stroke: 'var(--we-sweep-edge)' }} strokeOpacity=".8" />
                  </g>
                )}
                {minute < DAY && (
                  <g className={styles.sweep} transform={'rotate(' + azimuth(minute) + ')'}>
                    <path className={styles.now} d={'M0 0H' + RIM} />
                  </g>
                )}
                <circle className={styles.center} r="44" />
                <circle className={styles.centerDash} r="38" />
              </svg>
              <Byakugan className={styles.eye} />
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
              <span data-kind="ai">모델 목록 중 모의 규칙 미적중</span><span data-kind="rule">규칙도 적중</span>
              <span data-kind="done">검토 끝</span><span data-kind="outside">목록 밖 규칙 경보</span>
            </div>
            <p className={styles.readout}>
              {active ? [
                hhmm(active.candidate.minute), usd(active.candidate.usd),
                active.score === null ? '점수 없음' : '점수 ' + active.score.toFixed(2),
                rules || '모의 규칙 미적중',
                reviewed.has(active.case_id) ? '검토 끝' : '',
              ].filter(Boolean).join(' · ') : <>각도는 거래 시각이에요.<br />가운데에 가까울수록 위험 점수가 높아요.</>}
            </p>
          </div>
          {summary}
        </div>
      </div>
    </Glass>
  )
}
