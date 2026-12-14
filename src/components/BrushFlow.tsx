import type { CSSProperties } from 'react'
import { hhmm, usd } from '../data/sample'
import { shortAccounts } from '../ui/plainText'
import type { Txn } from '../types'
import './BrushFlow.css'

/**
 * 돈이 움직인 순서대로 붓 획을 긋는다.
 * 계좌는 처음 나온 순서대로 타원 위에 놓아, 돈이 돌아오면 한 바퀴가 보이게 한다.
 */
type Props = { candidate: Txn; evidence: Txn[]; instant?: boolean }

const W = 520
const BASE_H = 300

const delay = (s: number) => ({ '--d': `${s}s` }) as CSSProperties

export default function BrushFlow({ candidate, evidence, instant = false }: Props) {
  const txns = [candidate, ...evidence].sort((a, b) => a.minute - b.minute || a.id.localeCompare(b.id))

  const order: string[] = []
  for (const t of txns) for (const a of [t.from, t.to]) if (!order.includes(a)) order.push(a)
  const labels = shortAccounts(order)
  // 계좌가 많으면 그림을 키우고 원을 줄여 서로 덮지 않게 한다
  const H = BASE_H + Math.min(240, Math.max(0, order.length - 8) * 24)
  const r = order.length > 14 ? 17 : order.length > 8 ? 21 : 27
  const nodes = order.map((id, i) => {
    const angle = Math.PI + (2 * Math.PI * i) / order.length
    return { id, i, x: W / 2 + Math.cos(angle) * (W / 2 - 62), y: H / 2 + Math.sin(angle) * (H / 2 - 44) }
  })
  const pos = (id: string) => nodes.find((n) => n.id === id)!

  const edges = txns.map((t, i) => {
    const a = pos(t.from)
    const b = pos(t.to)
    // 원 바깥쪽으로 살짝 휘게
    const mx = (a.x + b.x) / 2
    const my = (a.y + b.y) / 2
    const dx = mx - W / 2
    const dy = my - H / 2
    const len = Math.hypot(dx, dy) || 1
    const bend = 26
    return {
      t,
      order: i,
      d: `M${a.x},${a.y} Q${mx + (dx / len) * bend},${my + (dy / len) * bend} ${b.x},${b.y}`,
      // 선 위 가운데(휜 곡선의 꼭짓점 근처)에 순서 번호를 단다
      lx: mx + (dx / len) * (bend / 2),
      ly: my + (dy / len) * (bend / 2),
      isCandidate: t.id === candidate.id,
    }
  })

  return (
    <svg
      className={`brushflow${instant ? ' instant' : ''}`}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="돈이 움직인 순서"
    >
      <defs>
        <filter id="brush" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} seed={4} />
          <feDisplacementMap in="SourceGraphic" scale={3.2} />
        </filter>
        <marker id="tip" viewBox="0 0 10 10" refX={8} refY={5} markerWidth={7} markerHeight={7} orient="auto">
          <path d="M0,1 L9,5 L0,9 z" fill="var(--ink)" />
        </marker>
        <marker id="tip-red" viewBox="0 0 10 10" refX={8} refY={5} markerWidth={7} markerHeight={7} orient="auto">
          <path d="M0,1 L9,5 L0,9 z" fill="var(--seal)" />
        </marker>
      </defs>

      {edges.map((e) => (
        <g key={e.t.id} className="edge" style={delay((e.order * 0.45) / Math.max(1, edges.length - 1))}>
          <path
            d={e.d}
            pathLength={1}
            className={`stroke${e.isCandidate ? ' cand' : ''}`}
            markerEnd={e.isCandidate ? 'url(#tip-red)' : 'url(#tip)'}
            data-order={e.order}
          />
          {/* 시각 · 금액은 옆 「돈이 움직인 순서」 표에 있다. 그래프에는 순서 번호만 둬서 글자가 겹치지 않게 한다. */}
          <g className={`step${e.isCandidate ? ' cand' : ''}`}>
            <title>{`${e.order + 1}. ${hhmm(e.t.minute)} ${e.t.from} → ${e.t.to} ${usd(e.t.usd)}`}</title>
            <circle cx={e.lx} cy={e.ly} r={order.length > 8 ? 12 : 16} />
            <text x={e.lx} y={e.ly + 6} textAnchor="middle">{e.order + 1}</text>
          </g>
        </g>
      ))}

      {nodes.map((n) => (
        <g key={n.id} className="node" style={delay(n.i * 0.03)}>
          <title>{`계좌 ${n.id}`}</title>
          <circle cx={n.x} cy={n.y} r={r} className="blot" />
          <text x={n.x} y={n.y + 5} className="acct" textAnchor="middle" style={{ fontSize: r * .62 }}>
            {labels.get(n.id)}
          </text>
        </g>
      ))}
    </svg>
  )
}
