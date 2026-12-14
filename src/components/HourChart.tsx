import { useMemo, useState } from 'react'
import './HourChart.css'

/**
 * 시간대별 경보 수 — 규칙 경보(먹 회색) 아래, AI 후보(빨강) 위로 쌓은 세로 막대.
 * 재생 시각까지만 그리고, 아직 오지 않은 시간은 비워 둔다.
 */
type Props = { ruleMinutes: number[]; aiMinutes: number[]; now: number; aiLabel?: string; title?: string }

const W = 960
const H = 200
const PAD = { l: 34, r: 8, t: 10, b: 26 }
const plotW = W - PAD.l - PAD.r
const plotH = H - PAD.t - PAD.b
const slot = plotW / 24
const barW = Math.min(24, slot - 8)
const GAP = 2

/** 위쪽 모서리만 4px 둥근 막대 */
function bar(x0: number, yTop: number, yBottom: number, round: boolean) {
  const hgt = yBottom - yTop
  if (hgt <= 0) return ''
  const r = round ? Math.min(4, hgt, barW / 2) : 0
  return `M${x0},${yBottom} V${yTop + r} Q${x0},${yTop} ${x0 + r},${yTop} H${x0 + barW - r} Q${x0 + barW},${yTop} ${x0 + barW},${yTop + r} V${yBottom} Z`
}

export default function HourChart({ ruleMinutes, aiMinutes, now, aiLabel = 'AI가 다시 고른 거래', title = '시간대별 경보 수' }: Props) {
  const [hover, setHover] = useState<number | null>(null)

  const bins = useMemo(
    () =>
      Array.from({ length: 24 }, (_, h) => {
        const inHour = (m: number) => m >= h * 60 && m < (h + 1) * 60 && m <= now
        return {
          h,
          rule: ruleMinutes.filter(inHour).length,
          ai: aiMinutes.filter(inHour).length,
          future: h * 60 > now,
        }
      }),
    [ruleMinutes, aiMinutes, now],
  )

  const top = Math.max(4, ...bins.map((b) => b.rule + b.ai))
  const step = top <= 10 ? 2 : top <= 20 ? 5 : 10
  const maxY = Math.ceil(top / step) * step
  const tickStep = maxY <= 10 ? 2 : maxY <= 20 ? 5 : 10
  const ticks = Array.from({ length: maxY / tickStep + 1 }, (_, i) => i * tickStep)

  const y = (v: number) => PAD.t + plotH - (v / maxY) * plotH
  const x = (h: number) => PAD.l + h * slot + (slot - barW) / 2

  const shapes = bins.map((b) => {
    const base = y(0)
    const ruleTop = y(b.rule)
    const aiBottom = b.ai ? ruleTop - (b.rule ? GAP : 0) : ruleTop
    const aiTop = aiBottom - (base - y(b.ai))
    return {
      ...b,
      rulePath: bar(x(b.h), ruleTop, base, b.ai === 0),
      aiPath: b.ai ? bar(x(b.h), aiTop, aiBottom, true) : '',
    }
  })

  const tip = hover === null ? null : bins[hover]
  const nowX = PAD.l + (Math.min(now, 1440) / 1440) * plotW
  const dim = (h: number) => (hover !== null && hover !== h ? ' dim' : '')

  return (
    <figure className="hc">
      <figcaption>
        <span className="title serif">{title}</span>
        <span className="legend">
          <i className="sw rule" />
          규칙 경보 <i className="sw ai" />
          {aiLabel}
        </span>
      </figcaption>

      <div className="wrap" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={'시간대별 규칙 경보와 ' + aiLabel + ' 수'}>
          <g className="grid">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} />
                <text x={PAD.l - 8} y={y(t) + 4} textAnchor="end">
                  {t}
                </text>
              </g>
            ))}
          </g>

          {shapes.map((s) => (
            <g key={s.h}>
              <rect
                className="hit"
                x={PAD.l + s.h * slot}
                y={PAD.t}
                width={slot}
                height={plotH}
                onMouseEnter={() => setHover(s.h)}
                onFocus={() => setHover(s.h)}
              />
              {s.rulePath && <path d={s.rulePath} className={`m-rule${dim(s.h)}`} />}
              {s.aiPath && <path d={s.aiPath} className={`m-ai${dim(s.h)}`} />}
              {s.h % 3 === 0 && (
                <text className="xl" x={PAD.l + s.h * slot} y={H - 8}>
                  {s.h}시
                </text>
              )}
            </g>
          ))}
          <text className="xl" x={W - PAD.r} y={H - 8} textAnchor="end">
            24시
          </text>

          <line className="now" x1={nowX} x2={nowX} y1={PAD.t - 4} y2={PAD.t + plotH} />
        </svg>

        {tip && !tip.future && (
          <div className="tip" style={{ left: `${((PAD.l + (tip.h + 0.5) * slot) / W) * 100}%` }}>
            <b>{tip.h}시대</b>
            <span>
              <i className="sw rule" />
              규칙 경보 {tip.rule}건
            </span>
            <span>
              <i className="sw ai" />
              {aiLabel} {tip.ai}건
            </span>
          </div>
        )}
      </div>
    </figure>
  )
}
