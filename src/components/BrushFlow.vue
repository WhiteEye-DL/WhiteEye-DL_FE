<script setup lang="ts">
import { computed } from 'vue'
import type { Txn } from '../types'
import { hhmm, usd } from '../data/sample'

/**
 * 돈이 움직인 순서대로 붓 획을 긋는다.
 * 계좌는 처음 나온 순서대로 타원 위에 놓아, 돈이 돌아오면 한 바퀴가 보이게 한다.
 */
const props = defineProps<{ candidate: Txn; evidence: Txn[]; instant?: boolean }>()

const W = 760
const H = 360

const txns = computed(() =>
  [props.candidate, ...props.evidence].sort((a, b) => a.minute - b.minute || a.id.localeCompare(b.id)),
)

const nodes = computed(() => {
  const order: string[] = []
  for (const t of txns.value) {
    for (const a of [t.from, t.to]) if (!order.includes(a)) order.push(a)
  }
  const n = order.length
  return order.map((id, i) => {
    const angle = Math.PI + (2 * Math.PI * i) / n
    return {
      id,
      x: W / 2 + Math.cos(angle) * (W / 2 - 90),
      y: H / 2 + Math.sin(angle) * (H / 2 - 60),
      i,
    }
  })
})

const pos = (id: string) => nodes.value.find((n) => n.id === id)!

const edges = computed(() =>
  txns.value.map((t, order) => {
    const a = pos(t.from)
    const b = pos(t.to)
    // 원 바깥쪽으로 살짝 휘게
    const mx = (a.x + b.x) / 2
    const my = (a.y + b.y) / 2
    const dx = mx - W / 2
    const dy = my - H / 2
    const len = Math.hypot(dx, dy) || 1
    const bend = 34
    const cx = mx + (dx / len) * bend
    const cy = my + (dy / len) * bend
    return {
      t,
      order,
      d: `M${a.x},${a.y} Q${cx},${cy} ${b.x},${b.y}`,
      lx: mx + (dx / len) * (bend + 22),
      ly: my + (dy / len) * (bend + 22),
      isCandidate: t.id === props.candidate.id,
    }
  }),
)
</script>

<template>
  <svg class="flow" :class="{ instant }" :viewBox="`0 0 ${W} ${H}`" role="img" aria-label="돈이 움직인 순서">
    <defs>
      <filter id="brush" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" />
        <feDisplacementMap in="SourceGraphic" scale="3.2" />
      </filter>
      <marker id="tip" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
        <path d="M0,1 L9,5 L0,9 z" fill="var(--ink)" />
      </marker>
      <marker id="tip-red" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
        <path d="M0,1 L9,5 L0,9 z" fill="var(--seal)" />
      </marker>
    </defs>

    <g v-for="e in edges" :key="e.t.id" class="edge" :style="{ '--d': `${(e.order * 0.45) / Math.max(1, edges.length - 1)}s` }">
      <path
        :d="e.d"
        pathLength="1"
        class="stroke"
        :class="{ cand: e.isCandidate }"
        filter="url(#brush)"
        :marker-end="e.isCandidate ? 'url(#tip-red)' : 'url(#tip)'"
        :data-order="e.order"
      />
      <text :x="e.lx" :y="e.ly - 8" class="when" text-anchor="middle">{{ e.order + 1 }}. {{ hhmm(e.t.minute) }}</text>
      <text :x="e.lx" :y="e.ly + 12" class="amt" text-anchor="middle">{{ usd(e.t.usd) }}</text>
    </g>

    <g v-for="n in nodes" :key="n.id" class="node" :style="{ '--d': `${n.i * 0.03}s` }">
      <circle :cx="n.x" :cy="n.y" r="22" class="blot" />
      <text :x="n.x" :y="n.y + 5" class="acct" text-anchor="middle">{{ n.id }}</text>
    </g>
  </svg>
</template>

<style scoped>
.flow {
  width: 100%;
  height: auto;
  overflow: visible;
}

.stroke {
  fill: none;
  stroke: var(--ink);
  stroke-width: 3.4;
  stroke-linecap: round;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: draw 0.35s var(--ease-ink) var(--d) forwards;
}

.stroke.cand {
  stroke: var(--seal);
  stroke-width: 4.6;
}

@keyframes draw {
  to {
    stroke-dashoffset: 0;
  }
}

.when,
.amt {
  opacity: 0;
  animation: bleed 0.3s var(--ease-ink) calc(var(--d) + 0.2s) forwards;
}

.when {
  font-family: var(--serif);
  font-size: 15px;
  font-weight: 700;
  fill: var(--ink);
}

.amt {
  font-size: 13px;
  fill: var(--wash);
}

.blot {
  fill: var(--paper);
  stroke: var(--ink);
  stroke-width: 2.4;
}

.node {
  opacity: 0;
  animation: bleed 0.3s var(--ease-ink) var(--d) forwards;
  transform-box: fill-box;
  transform-origin: center;
}

.acct {
  font-size: 13px;
  font-weight: 600;
  fill: var(--ink);
  font-variant-numeric: tabular-nums;
}
.instant .stroke,
.instant .when,
.instant .amt,
.instant .node {
  animation: none;
  opacity: 1;
  stroke-dashoffset: 0;
}
</style>
