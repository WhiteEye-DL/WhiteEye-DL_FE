<script setup lang="ts">
import { computed, ref } from 'vue'

/**
 * 시간대별 경보 수 — 규칙 경보(먹 회색) 아래, AI 후보(빨강) 위로 쌓은 세로 막대.
 * 재생 시각까지만 그리고, 아직 오지 않은 시간은 비워 둔다.
 */
const props = defineProps<{ ruleMinutes: number[]; aiMinutes: number[]; now: number }>()

const W = 960
const H = 200
const PAD = { l: 34, r: 8, t: 10, b: 26 }
const plotW = W - PAD.l - PAD.r
const plotH = H - PAD.t - PAD.b
const slot = plotW / 24
const barW = Math.min(24, slot - 8)

const bins = computed(() =>
  Array.from({ length: 24 }, (_, h) => {
    const inHour = (m: number) => m >= h * 60 && m < (h + 1) * 60 && m <= props.now
    return {
      h,
      rule: props.ruleMinutes.filter(inHour).length,
      ai: props.aiMinutes.filter(inHour).length,
      future: h * 60 > props.now,
    }
  }),
)

const maxY = computed(() => {
  const top = Math.max(4, ...bins.value.map((b) => b.rule + b.ai))
  const step = top <= 10 ? 2 : top <= 20 ? 5 : 10
  return Math.ceil(top / step) * step
})
const ticks = computed(() => {
  const step = maxY.value <= 10 ? 2 : maxY.value <= 20 ? 5 : 10
  return Array.from({ length: maxY.value / step + 1 }, (_, i) => i * step)
})

const y = (v: number) => PAD.t + plotH - (v / maxY.value) * plotH
const x = (h: number) => PAD.l + h * slot + (slot - barW) / 2

/** 위쪽 모서리만 4px 둥근 막대 */
function bar(x0: number, yTop: number, yBottom: number, round: boolean) {
  const hgt = yBottom - yTop
  if (hgt <= 0) return ''
  const r = round ? Math.min(4, hgt, barW / 2) : 0
  return `M${x0},${yBottom} V${yTop + r} Q${x0},${yTop} ${x0 + r},${yTop} H${x0 + barW - r} Q${x0 + barW},${yTop} ${x0 + barW},${yTop + r} V${yBottom} Z`
}

const GAP = 2
const shapes = computed(() =>
  bins.value.map((b) => {
    const base = y(0)
    const ruleTop = y(b.rule)
    const aiBottom = b.ai ? ruleTop - (b.rule ? GAP : 0) : ruleTop
    const aiTop = aiBottom - (base - y(b.ai))
    return {
      ...b,
      rulePath: bar(x(b.h), ruleTop, base, b.ai === 0),
      aiPath: b.ai ? bar(x(b.h), aiTop, aiBottom, true) : '',
    }
  }),
)

const hover = ref<number | null>(null)
const tip = computed(() => (hover.value === null ? null : bins.value[hover.value]))
const nowX = computed(() => PAD.l + (Math.min(props.now, 1440) / 1440) * plotW)
</script>

<template>
  <figure class="hc">
    <figcaption>
      <span class="title serif">시간대별 경보 수</span>
      <span class="legend">
        <i class="sw rule" />규칙 경보 <i class="sw ai" />AI가 다시 고른 거래
      </span>
    </figcaption>

    <div class="wrap" @mouseleave="hover = null">
      <svg :viewBox="`0 0 ${W} ${H}`" role="img" aria-label="시간대별 규칙 경보와 AI 후보 수">
        <g class="grid">
          <g v-for="t in ticks" :key="t">
            <line :x1="PAD.l" :x2="W - PAD.r" :y1="y(t)" :y2="y(t)" />
            <text :x="PAD.l - 8" :y="y(t) + 4" text-anchor="end">{{ t }}</text>
          </g>
        </g>

        <g v-for="s in shapes" :key="s.h">
          <rect
            class="hit"
            :x="PAD.l + s.h * slot"
            :y="PAD.t"
            :width="slot"
            :height="plotH"
            @mouseenter="hover = s.h"
            @focus="hover = s.h"
          />
          <path v-if="s.rulePath" :d="s.rulePath" class="m-rule" :class="{ dim: hover !== null && hover !== s.h }" />
          <path v-if="s.aiPath" :d="s.aiPath" class="m-ai" :class="{ dim: hover !== null && hover !== s.h }" />
          <text v-if="s.h % 3 === 0" class="xl" :x="PAD.l + s.h * slot" :y="H - 8">{{ s.h }}시</text>
        </g>
        <text class="xl" :x="W - PAD.r" :y="H - 8" text-anchor="end">24시</text>

        <line class="now" :x1="nowX" :x2="nowX" :y1="PAD.t - 4" :y2="PAD.t + plotH" />
      </svg>

      <div
        v-if="tip && !tip.future"
        class="tip"
        :style="{ left: `${((PAD.l + (tip.h + 0.5) * slot) / W) * 100}%` }"
      >
        <b>{{ tip.h }}시대</b>
        <span><i class="sw rule" />규칙 경보 {{ tip.rule }}건</span>
        <span><i class="sw ai" />AI가 다시 고른 거래 {{ tip.ai }}건</span>
      </div>
    </div>
  </figure>
</template>

<style scoped>
.hc {
  margin: 20px 0 0;
  max-width: 1100px;
}

figcaption {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 18px;
  margin-bottom: 6px;
}

.title {
  font-size: 16px;
  font-weight: 700;
}

.legend {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--ink-2);
}

.sw {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 2px;
}

.legend .sw.ai {
  margin-left: 10px;
}

.sw.rule {
  background: #3a3936;
}

.sw.ai {
  background: #e0473b;
}

.wrap {
  position: relative;
}

svg {
  display: block;
  width: 100%;
  height: auto;
}

.grid line {
  stroke: var(--hair);
  stroke-width: 1;
}

.grid text,
.xl {
  font-size: 12px;
  fill: var(--wash);
  font-variant-numeric: tabular-nums;
}

.m-rule {
  fill: #3a3936;
  transition: opacity 0.15s;
}

.m-ai {
  fill: #e0473b;
  transition: opacity 0.15s;
}

.dim {
  opacity: 0.35;
}

.hit {
  fill: transparent;
}

.now {
  stroke: var(--ink);
  stroke-width: 2;
}

.tip {
  position: absolute;
  top: 0;
  transform: translate(-50%, -100%);
  display: grid;
  gap: 2px;
  padding: 8px 10px;
  background: var(--ink);
  color: var(--paper);
  font-size: 13px;
  white-space: nowrap;
  border-radius: 4px;
  pointer-events: none;
}

.tip .sw {
  margin-right: 6px;
}
</style>
