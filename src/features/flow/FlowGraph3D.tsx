import { useEffect, useMemo, useRef, useState } from 'react'
import { hhmm, usd } from '../../data/sample'
import type { Txn } from '../../types'
import styles from './FlowGraph3D.module.css'

type Node = { id: string; x: number; y: number; z: number; main: boolean }
type Move = { n: number; t: Txn; a: number; b: number; cand: boolean }
type Pick = { kind: 'move'; index: number } | { kind: 'node'; index: number } | null
type Point = { x: number; y: number; f: number; z: number }

/**
 * 기준 거래까지의 돈 흐름을 3D 관계망으로 그린다.
 * 계좌 = 원, 이동 = 선, 선 위 번호 = 시간 순서, 빨간 선 = 지금 보는 거래.
 * 끌면 돌아가고, 선 · 계좌 · 아래 순서 표를 누르면 작은 상자로 상세를 보여 준다.
 */
export function FlowGraph3D({ candidate, transactions }: { candidate: Txn; transactions: Txn[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [pick, setPick] = useState<Pick>(null)
  const pickRef = useRef<Pick>(null)
  const view = useRef({ rotY: -.6, rotX: -.35, drag: null as null | { x: number; y: number; sx: number; sy: number }, last: [] as Point[] })

  const { nodes, moves } = useMemo(() => {
    const ids: string[] = [candidate.from, candidate.to]
    for (const t of transactions) for (const id of [t.from, t.to]) if (!ids.includes(id)) ids.push(id)
    const others = ids.length - 2
    const nodes: Node[] = ids.map((id, i) => {
      if (i === 0) return { id, x: -1.1, y: 0, z: 0, main: true }
      if (i === 1) return { id, x: 1.1, y: 0, z: 0, main: true }
      const a = ((i - 2) / Math.max(1, others)) * Math.PI * 2 + .4
      return { id, x: Math.cos(a) * .6, y: i % 2 ? -.8 : .72, z: Math.sin(a) * 1.3, main: false }
    })
    const moves: Move[] = transactions.map((t, i) => ({
      n: i + 1, t, a: ids.indexOf(t.from), b: ids.indexOf(t.to), cand: t.id === candidate.id,
    }))
    return { nodes, moves }
  }, [candidate, transactions])

  function choose(next: Pick) {
    pickRef.current = next
    setPick(next)
  }

  useEffect(() => {
    const cv = canvasRef.current
    const ctx = cv?.getContext?.('2d')
    if (!cv || !ctx) return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const v = view.current
    let raf = 0

    function project(p: { x: number; y: number; z: number }, w: number, h: number): Point {
      const cy = Math.cos(v.rotY), sy = Math.sin(v.rotY), cx = Math.cos(v.rotX), sx = Math.sin(v.rotX)
      const x = p.x * cy - p.z * sy
      let z = p.x * sy + p.z * cy
      const y = p.y * cx - z * sx
      z = p.y * sx + z * cx
      const f = 3.2 / (3.2 + z), s = Math.min(w, h) * .27
      return { x: w / 2 + x * s * f, y: h / 2 + y * s * f, f, z }
    }

    function draw(time: number) {
      if (!cv || !ctx) return
      const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      if (!v.drag && !reduced) v.rotY += .004
      const current = pickRef.current
      // 바닥 원판
      ctx.strokeStyle = '#3fb8dc33'
      ctx.lineWidth = 1
      for (let r = .6; r <= 1.8; r += .4) {
        ctx.beginPath()
        for (let a = 0; a <= Math.PI * 2 + .01; a += .1) {
          const p = project({ x: Math.cos(a) * r, y: 1.15, z: Math.sin(a) * r }, w, h)
          if (a === 0) ctx.moveTo(p.x, p.y)
          else ctx.lineTo(p.x, p.y)
        }
        ctx.stroke()
      }
      const P = nodes.map((n) => project(n, w, h))
      v.last = P
      moves.forEach((m, k) => {
        const A = P[m.a], B = P[m.b], on = current?.kind === 'move' && current.index === k
        ctx.strokeStyle = m.cand ? '#ff5a4e' : on ? '#8fe3ff' : '#3fb8dc99'
        ctx.lineWidth = m.cand ? 3 : on ? 2.6 : 1.4
        ctx.shadowColor = m.cand ? '#ff5a4e' : '#3fb8dc'
        ctx.shadowBlur = m.cand ? 14 : 6
        ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke()
        // 보낸 쪽에서 받은 쪽으로 흐르는 빛 알갱이
        const t = reduced ? .5 : ((time / (m.cand ? 900 : 1600)) + k * .23) % 1
        ctx.fillStyle = m.cand ? '#ffb3ad' : '#8fe3ff'
        ctx.beginPath(); ctx.arc(A.x + (B.x - A.x) * t, A.y + (B.y - A.y) * t, m.cand ? 4 : 2.6, 0, Math.PI * 2); ctx.fill()
      })
      ctx.shadowBlur = 0
      moves.forEach((m, k) => {
        const A = P[m.a], B = P[m.b], mx = A.x + (B.x - A.x) * .42, my = A.y + (B.y - A.y) * .42
        const on = current?.kind === 'move' && current.index === k
        ctx.fillStyle = m.cand ? '#ff5a4e' : on ? '#8fe3ff' : '#0b1014'
        ctx.strokeStyle = m.cand ? '#ff5a4e' : '#3fb8dc'
        ctx.lineWidth = 1.2
        ctx.beginPath(); ctx.arc(mx, my, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
        ctx.fillStyle = m.cand ? '#fff' : on ? '#071015' : '#dff4ff'
        ctx.font = '800 12px Pretendard, sans-serif'
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillText(String(m.n), mx, my + .5)
      })
      nodes.map((n, i) => ({ n, i, p: P[i] })).sort((a, b) => b.p.z - a.p.z).forEach(({ n, i, p }) => {
        const r = (n.main ? 25 : 18) * p.f, sel = current?.kind === 'node' && current.index === i
        ctx.fillStyle = sel ? '#12313d' : '#0b1014'
        ctx.strokeStyle = sel ? '#8fe3ff' : n.main ? '#dff7ff' : '#3fb8dc'
        ctx.lineWidth = n.main || sel ? 2.2 : 1.4
        ctx.shadowColor = '#3fb8dc'; ctx.shadowBlur = n.main ? 18 : 8
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
        ctx.shadowBlur = 0
        ctx.fillStyle = '#eef3f6'
        ctx.font = `700 ${Math.max(13, Math.round((n.main ? 14 : 13) * p.f))}px Pretendard, sans-serif`
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillText(n.id, p.x, p.y)
      })
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [nodes, moves])

  function onPointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    view.current.drag = { x: event.clientX, y: event.clientY, sx: event.clientX, sy: event.clientY }
    try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* 끌기 중 손이 밖으로 나가도 계속 받으려는 것 — 안 되면 그냥 둔다 */ }
  }
  function onPointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    const v = view.current
    if (!v.drag) return
    v.rotY += (event.clientX - v.drag.x) * .008
    v.rotX = Math.max(-1.2, Math.min(1.2, v.rotX + (event.clientY - v.drag.y) * .006))
    v.drag.x = event.clientX
    v.drag.y = event.clientY
  }
  function onPointerUp(event: React.PointerEvent<HTMLCanvasElement>) {
    const v = view.current
    const moved = v.drag && Math.hypot(event.clientX - v.drag.sx, event.clientY - v.drag.sy) > 4
    v.drag = null
    if (moved) return
    const box = event.currentTarget.getBoundingClientRect(), x = event.clientX - box.left, y = event.clientY - box.top
    let node = -1, nodeDist = Infinity
    v.last.forEach((p, i) => {
      const d = Math.hypot(p.x - x, p.y - y)
      if (d < (nodes[i].main ? 27 : 21) * p.f && d < nodeDist) { nodeDist = d; node = i }
    })
    if (node >= 0) return choose({ kind: 'node', index: node })
    let edge = -1, edgeDist = 9
    moves.forEach((m, k) => {
      const A = v.last[m.a], B = v.last[m.b]
      if (!A || !B) return
      const vx = B.x - A.x, vy = B.y - A.y
      const t = Math.max(0, Math.min(1, ((x - A.x) * vx + (y - A.y) * vy) / (vx * vx + vy * vy || 1)))
      const d = Math.hypot(A.x + vx * t - x, A.y + vy * t - y)
      if (d < edgeDist) { edgeDist = d; edge = k }
    })
    choose(edge >= 0 ? { kind: 'move', index: edge } : null)
  }

  const picked = pick?.kind === 'move' ? moves[pick.index] : null
  const account = pick?.kind === 'node' ? nodes[pick.index] : null
  const leftSide = (() => {
    const p = pick && (pick.kind === 'node' ? view.current.last[pick.index] : view.current.last[moves[pick.index].a])
    const w = canvasRef.current?.clientWidth ?? 0
    return p ? p.x > w / 2 : false
  })()

  return (
    <div className={styles.graph}>
      <div className={styles.stage}>
        <canvas ref={canvasRef} className={styles.canvas} aria-label="계좌와 돈이 움직인 관계망. 끌어서 돌리고 선이나 계좌를 눌러 상세를 볼 수 있어요"
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
          onPointerCancel={() => { view.current.drag = null }} />
        {(picked || account) && (
          <div className={styles.pop} data-target={picked?.cand ?? false} data-side={leftSide ? 'left' : 'right'} role="status">
            {picked && (
              <>
                <h4>{picked.n}번째 이동{picked.cand ? ' · 지금 보는 거래' : ''}</h4>
                <dl>
                  <dt>시각</dt><dd>{hhmm(picked.t.minute)}</dd>
                  <dt>보낸 계좌</dt><dd>{picked.t.from}</dd>
                  <dt>받은 계좌</dt><dd>{picked.t.to}</dd>
                  <dt>금액</dt><dd>{usd(picked.t.usd)}</dd>
                  <dt>방식</dt><dd>{picked.t.format}</dd>
                </dl>
              </>
            )}
            {account && <AccountBox id={account.id} moves={moves} candidate={candidate} />}
          </div>
        )}
        <span className={styles.help}>끌어서 돌려 보세요</span>
      </div>
      <div className={styles.steps}>
        <h3>거래 순서 <small>번호 = 시간 순서</small></h3>
        <ol>
          {moves.map((m, k) => (
            <li key={m.t.id}>
              <button type="button" data-target={m.cand} aria-pressed={pick?.kind === 'move' && pick.index === k}
                onClick={() => choose({ kind: 'move', index: k })} onMouseEnter={() => choose({ kind: 'move', index: k })}>
                <span className={styles.n}>{m.n}</span><time>{hhmm(m.t.minute)}</time>
                <span>{m.t.from} → {m.t.to}</span><strong>{usd(m.t.usd)}</strong>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}

function AccountBox({ id, moves, candidate }: { id: string; moves: Move[]; candidate: Txn }) {
  const incoming = moves.filter((m) => m.t.to === id)
  const outgoing = moves.filter((m) => m.t.from === id)
  const sum = (list: Move[]) => usd(list.reduce((total, m) => total + m.t.usd, 0))
  const role = id === candidate.from ? '이 거래에서 돈을 보낸 계좌' : id === candidate.to ? '이 거래에서 돈을 받은 계좌' : '같은 흐름에 엮인 계좌'
  return (
    <>
      <h4>계좌 {id}</h4>
      <p>{role}</p>
      <dl>
        <dt>받은 돈</dt><dd>{incoming.length}번 · {sum(incoming)}</dd>
        <dt>보낸 돈</dt><dd>{outgoing.length}번 · {sum(outgoing)}</dd>
        {incoming[0] && <><dt>처음 받은 시각</dt><dd>{hhmm(incoming[0].t.minute)}</dd></>}
      </dl>
    </>
  )
}
