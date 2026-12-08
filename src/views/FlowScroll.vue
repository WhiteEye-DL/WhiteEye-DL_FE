<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import HourChart from '../components/HourChart.vue'
import { DAYS, SPEEDS, hhmm, processedUntil, usd } from '../data/sample'
import type { AiCase } from '../types'

/** 시안 B — 하루를 가로 두루마리로 재생 (流 거래 흐름) */
const emit = defineEmits<{ 'open-review': [day: string, caseId: string | null] }>()

const dayKey = ref(DAYS[0].key)
const day = computed(() => DAYS.find((d) => d.key === dayKey.value)!)
const minute = ref(9 * 60)
const speed = ref(10)
const playing = ref(false)
const closed = computed(() => minute.value >= 1440)
const picked = ref<AiCase | null>(null)
/** 발표 모드: 큰 시계 + 두루마리. 평소에는 얇은 시간 막대 + 들어온 경보 목록 */
const presenting = ref(false)

let timer: number | undefined
const TICK = 100

function tick() {
  minute.value = Math.min(1440, minute.value + (speed.value * TICK) / 1000)
  if (closed.value) pause()
}

function play() {
  if (closed.value) return
  playing.value = true
  timer = window.setInterval(tick, TICK)
}

function pause() {
  playing.value = false
  window.clearInterval(timer)
}

function toggle() {
  if (playing.value) pause()
  else play()
}

function restart(from = 0) {
  pause()
  picked.value = null
  minute.value = from
}

watch(dayKey, () => restart(9 * 60))
onBeforeUnmount(pause)

const pct = (min: number) => `${(min / 1440) * 100}%`
const seenRules = computed(() => day.value.rules.filter((r) => r.minute <= minute.value))
const seenCases = computed(() =>
  day.value.cases.filter((c) => c.candidate.minute <= minute.value).sort((a, b) => b.score - a.score),
)
// 시각이 가까운 도장은 위아래로 엇갈려 찍는다
const sealRow = computed(() => {
  const rows: Record<string, number> = {}
  const sorted = [...day.value.cases].sort((a, b) => a.candidate.minute - b.candidate.minute)
  sorted.forEach((c, i) => {
    const prev = sorted[i - 1]
    rows[c.id] = prev && c.candidate.minute - prev.candidate.minute < 90 ? 1 - rows[prev.id] : 0
  })
  return rows
})
const processed = computed(() => processedUntil(minute.value))
const ruleSoFar = computed(() => seenRules.value.length)
const overflow = computed(() => Math.max(0, day.value.ruleTotal - day.value.k))

const hours = [0, 3, 6, 9, 12, 15, 18, 21, 24]

// 평소 화면: 방금 들어온 순서대로 (AI는 마감 전까지 잠정)
const recent = computed(() =>
  [
    ...seenRules.value.map((r) => ({ kind: 'rule' as const, id: r.id, minute: r.minute, label: r.rule, text: r.text, usd: r.txn.usd })),
    ...seenCases.value.map((c) => ({ kind: 'ai' as const, id: c.id, minute: c.candidate.minute, label: c.score.toFixed(2), text: c.headline, usd: c.candidate.usd })),
  ]
    .sort((a, b) => b.minute - a.minute)
    .slice(0, 60),
)
const clock = computed(() => hhmm(minute.value))
</script>

<template>
  <section class="flow" :class="{ present: presenting }">
    <header class="top">
      <div class="when">
        <div class="days" role="tablist" aria-label="재생할 날">
          <button
            v-for="d in DAYS"
            :key="d.key"
            role="tab"
            :aria-selected="d.key === dayKey"
            :class="{ on: d.key === dayKey }"
            @click="dayKey = d.key"
          >
            {{ d.label }}
          </button>
        </div>
        <p class="clock serif" :aria-label="`재생 시각 ${clock}`">{{ clock }}</p>
      </div>

      <div class="controls">
        <button class="play" :disabled="closed" @click="toggle">{{ playing ? '멈춤' : '재생' }}</button>
        <div class="speed" role="radiogroup" aria-label="재생 속도">
          <span>1초에</span>
          <button
            v-for="s in SPEEDS"
            :key="s.value"
            role="radio"
            :aria-checked="speed === s.value"
            :class="{ on: speed === s.value }"
            @click="speed = s.value"
          >
            {{ s.label }}
          </button>
        </div>
        <button class="ghost" @click="restart(0)">처음부터</button>
        <button class="ghost" :aria-pressed="presenting" @click="presenting = !presenting">
          {{ presenting ? '평소 화면으로' : '발표 모드' }}
        </button>
        <p class="demo">과거 거래 재생 시연. 실제 탐지 화면이 아닙니다.</p>
      </div>
    </header>

    <p class="story serif">
      지금까지 <b>{{ processed.toLocaleString() }}건</b>이 지나갔습니다.
      규칙이 <b>{{ ruleSoFar }}건</b>을 잡았고,
      <template v-if="day.cases.length">
        규칙이 통과시킨 거래 가운데 AI가 <b class="red">{{ seenCases.length }}건</b>을 다시 골랐습니다.
      </template>
      <template v-else>AI가 더 고를 여유는 없습니다.</template>
    </p>
    <p class="sub">
      <template v-if="!closed">아직 잠정입니다. 24시에 하루를 마감하면 확정됩니다.</template>
      <template v-else-if="overflow">마감했습니다. 규칙 경보가 하루 처리량 {{ day.k }}건을 {{ overflow }}건 넘었습니다.</template>
      <template v-else>마감했습니다. 확정된 AI 후보는 {{ day.cases.length }}건입니다.</template>
    </p>

    <HourChart
      v-if="!presenting"
      :rule-minutes="day.rules.map((r) => r.minute)"
      :ai-minutes="day.cases.map((c) => c.candidate.minute)"
      :now="minute"
    />

    <!-- 두루마리 (발표 모드) -->
    <div v-if="presenting" class="scroll" :class="{ closed }">
      <div v-if="presenting" class="roller left" aria-hidden="true" />
      <div class="paper">
        <div class="unrolled" :style="{ clipPath: `inset(0 ${100 - (minute / 1440) * 100}% 0 0)` }">
          <div class="midline" />
          <span v-for="h in hours" :key="h" class="hour" :style="{ left: pct(h * 60) }">{{ h }}시</span>

          <button
            v-for="r in seenRules"
            :key="r.id"
            class="dot"
            :style="{ left: pct(r.minute) }"
            :title="`${hhmm(r.minute)} ${r.rule} ${r.text}`"
          >
            <span class="tip">{{ hhmm(r.minute) }} {{ r.text }}<small>{{ r.rule }}, 모의 규칙</small></span>
          </button>

          <button
            v-for="c in seenCases"
            :key="c.id"
            class="seal serif"
            :class="{ on: picked?.id === c.id }"
            :style="{ left: pct(c.candidate.minute), top: sealRow[c.id] ? '30%' : '8%' }"
            :aria-label="`${c.name} ${hhmm(c.candidate.minute)}`"
            :title="`${c.name} ${hhmm(c.candidate.minute)} ${c.headline}`"
            @click="picked = c"
          >
            {{ c.id }}
          </button>
        </div>
        <div class="brush" :style="{ left: pct(minute) }" aria-hidden="true" />
      </div>
      <div v-if="presenting" class="roller right" :style="{ left: `calc(${pct(minute)} + 28px)` }" aria-hidden="true" />
      <div v-if="closed" class="end serif" aria-hidden="true">終</div>
    </div>
    <p v-if="presenting" class="legend">
      <span class="ldot" />규칙이 잡은 거래 <span class="lseal" />규칙은 통과했지만 AI가 다시 고른 거래
    </p>

    <Transition name="tag">
      <aside v-if="picked" class="tag" :key="picked.id">
        <p class="t serif">{{ picked.name }}, {{ hhmm(picked.candidate.minute) }}</p>
        <p class="h serif">{{ picked.headline }}</p>
        <p class="m">
          {{ picked.candidate.from }} → {{ picked.candidate.to }}, {{ usd(picked.candidate.usd) }}. 검토 우선순위
          {{ picked.score.toFixed(2) }}.
          <template v-if="!closed">{{ clock }}까지의 거래만 보고 판단한 값입니다.</template>
        </p>
        <div class="acts">
          <button class="open" @click="emit('open-review', day.key, picked.id)">이 거래 심사하기</button>
          <button class="ghost" @click="picked = null">닫기</button>
        </div>
      </aside>
    </Transition>

    <table v-if="!presenting && recent.length" class="recent">
      <caption>들어온 경보 <small>최근 순서, 최대 60건</small></caption>
      <tbody>
        <tr v-for="x in recent" :key="x.id" :class="x.kind">
          <td class="src">{{ x.kind === 'ai' ? (closed ? 'AI' : 'AI 잠정') : '규칙' }}</td>
          <td class="t serif">{{ hhmm(x.minute) }}</td>
          <td class="amt">{{ usd(x.usd) }}</td>
          <td class="lb">{{ x.label }}</td>
          <td class="tx">{{ x.text }}</td>
        </tr>
      </tbody>
    </table>

    <div v-if="closed" class="close-row">
      <button class="open big" @click="emit('open-review', day.key, null)">오늘 검토 시작</button>
    </div>
  </section>
</template>

<style scoped>
.flow {
  height: 100%;
  overflow-y: auto;
  padding: 28px clamp(28px, 5vw, 72px) 40px;
}

.top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-end;
  gap: 18px;
}

.days {
  display: flex;
  gap: 18px;
}

.days button {
  padding: 0 0 4px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  font-size: 17px;
  color: var(--wash);
  cursor: pointer;
}

.days button.on {
  border-color: var(--ink);
  color: var(--ink);
  font-weight: 700;
}

.clock {
  margin: 4px 0 0;
  font-size: 64px;
  font-weight: 900;
  line-height: 0.95;
  letter-spacing: -0.04em;
  font-variant-numeric: tabular-nums;
}

.controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 12px 18px;
  max-width: 560px;
}

.play {
  min-width: 120px;
  padding: 16px 28px;
  border: 0;
  border-radius: 4px;
  background: var(--ink);
  color: var(--paper);
  font-size: 20px;
  font-weight: 700;
  cursor: pointer;
}

.play:disabled {
  background: var(--wash-2);
}

.speed {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--ink-2);
}

.speed span {
  margin-right: 6px;
}

.speed button {
  padding: 8px 12px;
  border: 1.5px solid var(--hair);
  border-radius: 4px;
  background: none;
  cursor: pointer;
}

.speed button.on {
  border-color: var(--ink);
  font-weight: 700;
}

.ghost {
  padding: 8px 4px;
  border: 0;
  background: none;
  color: var(--ink-2);
  text-decoration: underline;
  text-underline-offset: 4px;
  cursor: pointer;
}

.demo {
  flex-basis: 100%;
  margin: 0;
  text-align: right;
  font-size: 12px;
  color: var(--wash);
}

.story {
  max-width: 34em;
  margin: 16px 0 0;
  font-size: 22px;
  line-height: 1.45;
  font-weight: 400;
}

.story b {
  font-weight: 900;
  font-variant-numeric: tabular-nums;
}

.story b.red {
  color: var(--seal-deep);
}

.sub {
  margin: 8px 0 0;
  color: var(--ink-2);
}

/* 두루마리 */
.scroll {
  position: relative;
  height: 120px;
  margin: 22px 0 0;
}

.present .story {
  font-size: clamp(24px, 2.4vw, 34px);
}

.present .clock {
  font-size: clamp(88px, 11vw, 148px);
}

.present .scroll {
  height: 250px;
  margin: 34px 28px 0;
}

.present .dot {
  width: 12px;
  height: 12px;
  margin-left: -6px;
}

.dot {
  width: 8px;
  height: 8px;
  margin-left: -4px;
}

.flow:not(.present) .seal {
  top: 22% !important;
  width: 10px;
  height: 10px;
  margin-left: -5px;
  padding: 0;
  border: 0;
  border-radius: 2px;
  background: var(--seal);
  font-size: 0;
}

.flow:not(.present) .end {
  width: 80px;
  height: 80px;
  margin-top: -40px;
  font-size: 52px;
  border-width: 4px;
}

.recent {
  width: 100%;
  max-width: 1100px;
  margin-top: 22px;
  border-collapse: collapse;
  font-size: 14px;
}

.recent caption {
  padding-bottom: 6px;
  text-align: left;
  font-family: var(--serif);
  font-weight: 700;
  font-size: 16px;
}

.recent caption small {
  margin-left: 8px;
  font-family: var(--sans);
  font-weight: 400;
  font-size: 12px;
  color: var(--wash);
}

.recent td {
  padding: 7px 12px 7px 0;
  border-top: 1px solid var(--hair);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.recent .src {
  width: 64px;
  font-size: 12px;
  color: var(--wash);
}

.recent tr.ai .src {
  color: var(--seal-deep);
  font-weight: 700;
}

.recent .t {
  width: 56px;
  font-weight: 700;
}

.recent .amt {
  width: 110px;
  text-align: right;
}

.recent .lb {
  width: 56px;
  font-weight: 700;
}

.recent .tx {
  color: var(--ink-2);
  white-space: normal;
}

.paper {
  position: absolute;
  inset: 18px 0;
}

.unrolled {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(180deg, rgba(0, 0, 0, 0.035), transparent 14%, transparent 86%, rgba(0, 0, 0, 0.04)),
    var(--paper-deep);
  border-top: 1px solid var(--wash-2);
  border-bottom: 1px solid var(--wash-2);
}

.midline {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: 1px;
  background: var(--wash-2);
}

.hour {
  position: absolute;
  bottom: 8px;
  transform: translateX(-50%);
  font-size: 12px;
  color: var(--wash);
  white-space: nowrap;
}

.hour:first-of-type {
  transform: translateX(4px);
}

.hour:last-of-type {
  transform: translateX(calc(-100% - 4px));
}

/* 규칙 경보: 아래쪽 먹점 */
.dot {
  position: absolute;
  top: 64%;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--ink);
  cursor: default;
  animation: bleed 0.6s var(--ease-ink) both;
}

.dot .tip {
  position: absolute;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  display: none;
  padding: 6px 10px;
  background: var(--ink);
  color: var(--paper);
  font-size: 13px;
  white-space: nowrap;
  border-radius: 3px;
}

.dot .tip small {
  display: block;
  color: var(--wash-2);
}

.dot:hover .tip,
.dot:focus-visible .tip {
  display: block;
}

/* AI 후보: 위쪽 빨간 도장 */
.seal {
  --rot: -7deg;
  position: absolute;
  top: 14%;
  width: 46px;
  height: 46px;
  margin-left: -23px;
  border: 3px solid var(--seal);
  border-radius: 5px;
  background: var(--paper);
  color: var(--seal);
  font-size: 22px;
  font-weight: 900;
  cursor: pointer;
  animation: stamp 0.5s var(--ease-stamp) both;
}

.seal.on {
  background: var(--seal);
  color: #fff;
}

/* 붓: 지금 시각 */
.brush {
  position: absolute;
  top: -8px;
  bottom: -8px;
  width: 3px;
  margin-left: -1px;
  background: var(--ink);
  border-radius: 2px;
}

.roller {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 22px;
  border-radius: 11px;
  background: linear-gradient(90deg, #1b1a18, #4a4741 45%, #141311);
}

.roller.left {
  left: -28px;
}

.roller.right {
  transition: left 0.1s linear;
}

.scroll.closed .roller.right {
  left: calc(100% + 6px) !important;
}

.end {
  --rot: -8deg;
  position: absolute;
  right: 40px;
  top: 50%;
  display: grid;
  place-items: center;
  width: 150px;
  height: 150px;
  margin-top: -75px;
  border: 7px solid var(--seal);
  border-radius: 10px;
  background: rgba(251, 250, 247, 0.75);
  color: var(--seal);
  font-size: 100px;
  font-weight: 900;
  animation: stamp 0.55s var(--ease-stamp) both;
}

.legend {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 14px 28px 0;
  font-size: 13px;
  color: var(--ink-2);
}

.ldot,
.lseal {
  display: inline-block;
  width: 10px;
  height: 10px;
  background: var(--ink);
  border-radius: 50%;
}

.lseal {
  margin-left: 14px;
  border: 2px solid var(--seal);
  background: none;
  border-radius: 2px;
}

/* 매단 쪽지 */
.tag {
  position: relative;
  max-width: 640px;
  margin: 26px 0 0 28px;
  padding: 20px 24px 18px;
  border: 1px solid var(--wash-2);
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 14px 30px -18px rgba(10, 10, 10, 0.35);
}

.tag .t {
  margin: 0;
  font-weight: 700;
  color: var(--ink-2);
}

.tag .h {
  margin: 6px 0 0;
  font-size: 26px;
  font-weight: 900;
  line-height: 1.3;
}

.tag .m {
  margin: 8px 0 0;
  color: var(--ink-2);
}

.acts {
  display: flex;
  gap: 16px;
  align-items: center;
  margin-top: 14px;
}

.open {
  padding: 12px 22px;
  border: 0;
  border-radius: 4px;
  background: var(--seal);
  color: #fff;
  font-size: 17px;
  font-weight: 700;
  cursor: pointer;
}

.open.big {
  padding: 16px 32px;
  font-size: 20px;
}

.close-row {
  margin: 26px 0 0 28px;
}

.tag-enter-active,
.tag-leave-active {
  transition:
    opacity 0.3s var(--ease-ink),
    transform 0.4s var(--ease-ink);
}

.tag-enter-from,
.tag-leave-to {
  opacity: 0;
  transform: translateY(-10px);
}
</style>
