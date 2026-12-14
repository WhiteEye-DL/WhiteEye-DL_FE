import { useEffect, useMemo, useRef, useState } from 'react'
import { hhmm, usd } from '../../data/sample'
import { formatLabel, shortAccounts } from '../../ui/plainText'
import type { Txn } from '../../types'
import styles from './FlowGraph3D.module.css'

type Node = { id: string; x: number; y: number; z: number; main: boolean; hidden: boolean }
type Move = { n: number; t: Txn; a: number; b: number; cand: boolean; hidden: boolean }
type Pick = { kind: 'move'; index: number } | { kind: 'node'; index: number } | null
type Point = { x: number; y: number; f: number; z: number }

/**
 * 기준 거래까지의 돈 흐름을 3D 관계망으로 그린다.
 * 계좌 = 원, 이동 = 선, 선 위 번호 = 시간 순서, 빨간 선 = 지금 보는 거래.
 * 끌면 돌아가고, 선 · 계좌 · 아래 순서 표를 누르면 작은 상자로 상세를 보여 준다.
 * hidden에 든 거래는 「지금 시야에서 안 보이는 거래」로 흐린 점선 · 물음표로만 그린다(은행 시야 비교용).
 */
export function FlowGraph3D({ candidate, transactions, hidden, hiddenNote = '이 시야에서는 보이지 않는 거래예요' }: {
  candidate: Txn
  transactions: Txn[]
  hidden?: ReadonlySet<string>
  hiddenNote?: string
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [pick, setPick] = useState<Pick>(null)
  const pickRef = useRef<Pick>(null)
  const view = useRef({ rotY: -.6, rotX: -.35, drag: null as null | { x: number; y: number; sx: number; sy: number }, last: [] as Point[], curves: [] as Point[][] })

  const { nodes, moves } = useMemo(() => {
    const ids: string[] = [candidate.from, candidate.to]
    for (const t of transactions) for (const id of [t.from, t.to]) if (!ids.includes(id)) ids.push(id)
    const others = ids.length - 2
    const nodes: Node[] = ids.map((id, i) => {
      // 기준 계좌에 붙은 거래가 하나도 안 보이면 그 계좌도 「모르는 계좌」
      const seen = (id: string) => transactions.some((t) => (t.from === id || t.to === id) && !hidden?.has(t.id))
      if (i === 0) return { id, x: -1.1, y: 0, z: 0, main: true, hidden: false }
      if (i === 1) return { id, x: 1.1, y: 0, z: 0, main: true, hidden: false }
      const a = ((i - 2) / Math.max(1, others)) * Math.PI * 2 + .4
      return { id, x: Math.cos(a) * .6, y: i % 2 ? -.8 : .72, z: Math.sin(a) * 1.3, main: false, hidden: !seen(id) }
    })
    const moves: Move[] = transactions.map((t, i) => ({
      n: i + 1, t, a: ids.indexOf(t.from), b: ids.indexOf(t.to), cand: t.id === candidate.id, hidden: !!hidden?.has(t.id),
    }))
    return { nodes, moves }
  }, [candidate, transactions, hidden])
  // 원 안에는 짧은 번호만 쓰고, 전체 번호는 눌렀을 때와 거래 순서에 보인다
  const labels = useMemo(() => shortAccounts(nodes.map((node) => node.id)), [nodes])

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
      const f = 3.2 / (3.2 + z), s = Math.min(w * .9, h) * .32
      return { x: w / 2 + x * s * f, y: h * .42 + y * s * f, f, z }
    }

    // 배경 별 — 장면과 같이 돌아 깊이감을 준다
    const stars = Array.from({ length: 70 }, (_, i) => {
      const u = ((i * 73) % 97) / 97, w2 = ((i * 151) % 89) / 89
      const a = u * Math.PI * 2, b = Math.acos(2 * w2 - 1)
      return { x: Math.sin(b) * Math.cos(a) * 3.4, y: Math.cos(b) * 2.2, z: Math.sin(b) * Math.sin(a) * 3.4 }
    })
    const lift = (k: number) => -.42 - (k % 3) * .14
    const width = (amount: number) => 1 + Math.max(0, Math.min(3, Math.log10(Math.max(amount, 1)) - 2)) * .55
    const depth = (f: number) => .4 + .6 * Math.max(0, Math.min(1, (f - .72) / .5))
    const at = (c: Point[], t: number) => {
      const [A, C, B] = c, u = 1 - t
      return { x: u * u * A.x + 2 * u * t * C.x + t * t * B.x, y: u * u * A.y + 2 * u * t * C.y + t * t * B.y }
    }

    function draw(time: number) {
      if (!cv || !ctx) return
      const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      if (!v.drag && !reduced) v.rotY += .0035
      const current = pickRef.current

      for (const star of stars) {
        const p = project(star, w, h)
        if (p.z < -2.5) continue
        ctx.fillStyle = `rgba(143, 227, 255, ${.12 + .25 * depth(p.f)})`
        ctx.fillRect(p.x, p.y, 1.4, 1.4)
      }

      // 바닥 — 동심원과 방사선이 가운데서 바깥으로 옅어진다
      for (let r = .4; r <= 2; r += .4) {
        ctx.strokeStyle = `rgba(63, 184, 220, ${.32 - r * .12})`
        ctx.lineWidth = 1
        ctx.beginPath()
        for (let a = 0; a <= Math.PI * 2 + .01; a += .08) {
          const q = project({ x: Math.cos(a) * r, y: 1.15, z: Math.sin(a) * r }, w, h)
          if (a === 0) ctx.moveTo(q.x, q.y)
          else ctx.lineTo(q.x, q.y)
        }
        ctx.stroke()
      }
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
        const p0 = project({ x: Math.cos(a) * .4, y: 1.15, z: Math.sin(a) * .4 }, w, h)
        const p1 = project({ x: Math.cos(a) * 2, y: 1.15, z: Math.sin(a) * 2 }, w, h)
        const g = ctx.createLinearGradient(p0.x, p0.y, p1.x, p1.y)
        g.addColorStop(0, 'rgba(63, 184, 220, .22)'); g.addColorStop(1, 'rgba(63, 184, 220, 0)')
        ctx.strokeStyle = g
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke()
      }

      const P = nodes.map((n) => project(n, w, h))
      v.last = P

      // 계좌에서 바닥으로 내린 그림자 선
      nodes.forEach((n, i) => {
        const floor = project({ x: n.x, y: 1.15, z: n.z }, w, h)
        ctx.globalAlpha = depth(P[i].f) * (n.hidden ? .25 : .7)
        ctx.setLineDash([2, 4])
        ctx.strokeStyle = n.main ? '#dff7ff66' : '#3fb8dc55'
        ctx.beginPath(); ctx.moveTo(P[i].x, P[i].y); ctx.lineTo(floor.x, floor.y); ctx.stroke()
        ctx.setLineDash([])
        ctx.fillStyle = n.main ? '#dff7ff55' : '#3fb8dc44'
        ctx.beginPath(); ctx.ellipse(floor.x, floor.y, 9 * floor.f, 3 * floor.f, 0, 0, Math.PI * 2); ctx.fill()
      })
      ctx.globalAlpha = 1

      // 이동 = 위로 휘는 곡선, 굵기는 금액, 받는 쪽으로 갈수록 밝아짐
      const curves = moves.map((m, k) => {
        const a = nodes[m.a], b = nodes[m.b]
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + lift(k), z: (a.z + b.z) / 2 }
        return [P[m.a], project(mid, w, h), P[m.b]]
      })
      v.curves = curves
      moves.forEach((m, k) => {
        const c = curves[k], [A, C, B] = c, on = current?.kind === 'move' && current.index === k
        if (m.hidden) {
          // 안 보이는 거래 — 흐린 회색 점선만, 금액 굵기 · 화살촉 · 빛 알갱이 없음
          ctx.globalAlpha = depth((A.f + B.f) / 2) * (on ? .9 : .45)
          ctx.strokeStyle = on ? '#93a0aa' : '#5d6870'
          ctx.lineWidth = 1.2
          ctx.setLineDash([4, 6])
          ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.quadraticCurveTo(C.x, C.y, B.x, B.y); ctx.stroke()
          ctx.setLineDash([])
          return
        }
        const color = m.cand ? '255, 90, 78' : on ? '143, 227, 255' : '63, 184, 220'
        ctx.globalAlpha = depth((A.f + B.f) / 2)
        const g = ctx.createLinearGradient(A.x, A.y, B.x, B.y)
        g.addColorStop(0, `rgba(${color}, .25)`); g.addColorStop(1, `rgba(${color}, ${m.cand || on ? 1 : .8})`)
        ctx.strokeStyle = g
        ctx.lineWidth = width(m.t.usd) + (m.cand ? 1.4 : on ? 1 : 0)
        ctx.shadowColor = `rgb(${color})`
        ctx.shadowBlur = m.cand ? 16 : on ? 12 : 5
        ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.quadraticCurveTo(C.x, C.y, B.x, B.y); ctx.stroke()
        // 화살촉 — 받는 계좌 바로 앞
        const tip = at(c, .82), back = at(c, .76)
        const ang = Math.atan2(tip.y - back.y, tip.x - back.x), size = 6 + (m.cand ? 2 : 0)
        ctx.fillStyle = `rgba(${color}, .95)`
        ctx.beginPath()
        ctx.moveTo(tip.x + Math.cos(ang) * size, tip.y + Math.sin(ang) * size)
        ctx.lineTo(tip.x + Math.cos(ang + 2.5) * size, tip.y + Math.sin(ang + 2.5) * size)
        ctx.lineTo(tip.x + Math.cos(ang - 2.5) * size, tip.y + Math.sin(ang - 2.5) * size)
        ctx.closePath(); ctx.fill()
        // 꼬리 달린 빛 알갱이
        const head = reduced ? .5 : ((time / (m.cand ? 1100 : 1900)) + k * .23) % 1
        for (let j = 0; j < 7; j++) {
          const t = head - j * .025
          if (t < 0) break
          const q = at(c, t)
          ctx.fillStyle = m.cand ? `rgba(255, 190, 185, ${1 - j / 7})` : `rgba(200, 244, 255, ${1 - j / 7})`
          ctx.beginPath(); ctx.arc(q.x, q.y, (m.cand ? 3.6 : 2.4) * (1 - j / 10), 0, Math.PI * 2); ctx.fill()
        }
      })
      ctx.shadowBlur = 0
      ctx.globalAlpha = 1

      // 시간 순서 번호 — 곡선 꼭대기
      moves.forEach((m, k) => {
        const q = at(curves[k], .5), on = current?.kind === 'move' && current.index === k
        if (m.hidden) {
          ctx.globalAlpha = on ? 1 : .6
          ctx.fillStyle = '#0b1014e6'; ctx.strokeStyle = '#5d6870'; ctx.lineWidth = 1
          ctx.setLineDash([2, 2])
          ctx.beginPath(); ctx.arc(q.x, q.y, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
          ctx.setLineDash([])
          ctx.fillStyle = '#93a0aa'
          ctx.font = '700 12px Pretendard, sans-serif'
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
          ctx.fillText('?', q.x, q.y + .5)
          ctx.globalAlpha = 1
          return
        }
        ctx.fillStyle = m.cand ? '#ff5a4e' : on ? '#8fe3ff' : '#0b1014e6'
        ctx.strokeStyle = m.cand ? '#ffb3ad' : on ? '#dff7ff' : '#3fb8dc'
        ctx.lineWidth = 1.2
        ctx.beginPath(); ctx.arc(q.x, q.y, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
        ctx.fillStyle = m.cand ? '#fff' : on ? '#071015' : '#dff4ff'
        ctx.font = '800 12px Pretendard, sans-serif'
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillText(String(m.n), q.x, q.y + .5)
      })

      // 계좌 = 빛나는 구, 먼 것부터 그린다
      nodes.map((n, i) => ({ n, i, p: P[i] })).sort((a, b) => b.p.z - a.p.z).forEach(({ n, i, p }) => {
        const r = (n.main ? 24 : 17) * p.f, sel = current?.kind === 'node' && current.index === i
        if (n.hidden) {
          // 모르는 계좌 — 빈 점선 원과 물음표
          ctx.globalAlpha = depth(p.f) * (sel ? .95 : .55)
          ctx.fillStyle = '#070b0e'
          ctx.strokeStyle = sel ? '#93a0aa' : '#5d6870'
          ctx.lineWidth = 1.2
          ctx.setLineDash([3, 3])
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
          ctx.setLineDash([])
          ctx.fillStyle = '#93a0aa'
          ctx.font = '700 14px Pretendard, sans-serif'
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
          ctx.fillText('?', p.x, p.y)
          ctx.globalAlpha = 1
          return
        }
        ctx.globalAlpha = depth(p.f)
        const g = ctx.createRadialGradient(p.x - r * .35, p.y - r * .4, r * .1, p.x, p.y, r)
        if (n.main) { g.addColorStop(0, '#3d7f93'); g.addColorStop(.6, '#12303a'); g.addColorStop(1, '#081217') }
        else { g.addColorStop(0, sel ? '#2f6c7e' : '#1d4652'); g.addColorStop(1, '#081115') }
        ctx.fillStyle = g
        ctx.shadowColor = '#3fb8dc'; ctx.shadowBlur = n.main || sel ? 22 : 10
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill()
        ctx.shadowBlur = 0
        ctx.strokeStyle = sel ? '#8fe3ff' : n.main ? '#dff7ff' : '#3fb8dccc'
        ctx.lineWidth = n.main || sel ? 2 : 1.2
        ctx.stroke()
        if (n.main) {
          // 기준 거래 두 계좌에는 도는 궤도 고리
          ctx.strokeStyle = '#8fe3ff88'
          ctx.lineWidth = 1
          ctx.setLineDash([3, 5])
          ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 1.55, r * .55, reduced ? -.3 : time / 2200 + i, 0, Math.PI * 2); ctx.stroke()
          ctx.setLineDash([])
        }
        ctx.fillStyle = '#eef3f6'
        ctx.font = `700 ${Math.max(13, Math.round((n.main ? 14 : 13) * p.f))}px Pretendard, sans-serif`
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillText(labels.get(n.id) ?? n.id, p.x, p.y)
        if (n.main) {
          ctx.fillStyle = '#93a0aa'
          ctx.font = '600 13px Pretendard, sans-serif'
          ctx.fillText(i === 0 ? '보낸 계좌' : '받은 계좌', p.x, p.y + r + 14)
        }
      })
      ctx.globalAlpha = 1
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [nodes, moves, labels])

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
    v.curves.forEach(([A, C, B], k) => {
      // 곡선을 잘게 나눠 가장 가까운 점까지의 거리를 잰다
      for (let i = 0; i <= 24; i++) {
        const t = i / 24, u = 1 - t
        const d = Math.hypot(u * u * A.x + 2 * u * t * C.x + t * t * B.x - x, u * u * A.y + 2 * u * t * C.y + t * t * B.y - y)
        if (d < edgeDist) { edgeDist = d; edge = k }
      }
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
          <div className={styles.pop} data-target={picked?.cand ?? false} data-hidden={!!(picked?.hidden || account?.hidden)} data-side={leftSide ? 'left' : 'right'} role="status">
            {picked?.hidden && (
              <>
                <h4>{picked.n}번째 이동 · 보이지 않음</h4>
                <p>{hiddenNote}</p>
              </>
            )}
            {account?.hidden && (
              <>
                <h4>모르는 계좌</h4>
                <p>{hiddenNote}</p>
              </>
            )}
            {picked && !picked.hidden && (
              <>
                <h4>{picked.n}번째 이동{picked.cand ? ' · 지금 보는 거래' : ''}</h4>
                <dl>
                  <dt>시각</dt><dd>{hhmm(picked.t.minute)}</dd>
                  <dt>보낸 계좌</dt><dd>{picked.t.from}</dd>
                  <dt>받은 계좌</dt><dd>{picked.t.to}</dd>
                  <dt>금액</dt><dd>{usd(picked.t.usd)}</dd>
                  <dt>방식</dt><dd>{formatLabel(picked.t.format)}</dd>
                </dl>
              </>
            )}
            {account && !account.hidden && <AccountBox id={account.id} moves={moves.filter((m) => !m.hidden)} candidate={candidate} />}
          </div>
        )}
        <span className={styles.help}>끌어서 돌려 보세요</span>
      </div>
      <div className={styles.steps}>
        <h3>거래 순서 <small>번호 = 시간 순서</small></h3>
        <ol>
          {moves.map((m, k) => (
            <li key={m.t.id}>
              <button type="button" data-target={m.cand} data-hidden={m.hidden} aria-pressed={pick?.kind === 'move' && pick.index === k}
                onClick={() => choose({ kind: 'move', index: k })} onMouseEnter={() => choose({ kind: 'move', index: k })}>
                <span className={styles.n}>{m.n}</span><time>{m.hidden ? '?' : hhmm(m.t.minute)}</time>
                {m.hidden
                  ? <><span>보이지 않는 거래</span><strong>?</strong></>
                  : <><span>{m.t.from} → {m.t.to}</span><strong>{usd(m.t.usd)}</strong></>}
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
