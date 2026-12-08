<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import BrushFlow from '../components/BrushFlow.vue'
import { CRITERIA, DAYS, OPINIONS, hhmm, usd } from '../data/sample'
import type { Criterion, Opinion, Review } from '../types'

/** 시안 A — 한 장씩 넘기는 심사 (README S-01 심사 대기 목록 + S-02 거래 상세) */
const props = defineProps<{ dayKey: string; focusCase: string | null }>()

const day = computed(() => DAYS.find((d) => d.key === props.dayKey) ?? DAYS[0])
const cases = computed(() => day.value.cases)
const reviews = reactive<Record<string, Review>>({})

const index = ref(0)
const current = computed(() => cases.value[index.value])
const left = computed(() => cases.value.filter((c) => !reviews[c.id]).length)
const aiCount = computed(() => cases.value.length)
const overflow = computed(() => Math.max(0, day.value.ruleTotal - day.value.k))

const opinion = ref<Opinion | null>(null)
const reason = ref('')
const stamping = ref(false)
const reasonBox = ref<HTMLTextAreaElement | null>(null)
const canSave = computed(() => opinion.value !== null && reason.value.trim().length > 0)

watch(
  () => [props.dayKey, props.focusCase],
  () => {
    const i = cases.value.findIndex((c) => c.id === props.focusCase)
    index.value = i >= 0 ? i : 0
  },
  { immediate: true },
)

watch(current, (c) => {
  const saved = c && reviews[c.id]
  opinion.value = saved ? saved.opinion : null
  reason.value = saved ? saved.reason : ''
})

function pick(o: Opinion) {
  opinion.value = o
  nextTick(() => reasonBox.value?.focus())
}

function move(step: number) {
  const n = cases.value.length
  if (!n) return
  index.value = (index.value + step + n) % n
}

function save() {
  const c = current.value
  if (!c || !canSave.value || !opinion.value) return
  reviews[c.id] = { caseId: c.id, opinion: opinion.value, reason: reason.value.trim(), savedAt: new Date().toISOString() }
  stamping.value = true
  window.setTimeout(() => {
    stamping.value = false
    const next = cases.value.findIndex((x, i) => i > index.value && !reviews[x.id])
    const first = cases.value.findIndex((x) => !reviews[x.id])
    if (next >= 0) index.value = next
    else if (first >= 0) index.value = first
  }, 1300)
}

function onKey(e: KeyboardEvent) {
  const typing = (e.target as HTMLElement)?.tagName === 'TEXTAREA'
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault()
    save()
    return
  }
  if (typing) return
  const o = OPINIONS.find((x) => x.key === e.key)
  if (o) {
    e.preventDefault()
    pick(o.value)
  } else if (e.key === 'j' || e.key === 'ArrowDown') move(1)
  else if (e.key === 'k' || e.key === 'ArrowUp') move(-1)
}

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const allCriteria: Criterion[] = [1, 2, 3, 4]
const timeline = computed(() =>
  current.value
    ? [current.value.candidate, ...current.value.evidence].sort((a, b) => a.minute - b.minute)
    : [],
)
const label = (o: Opinion) => OPINIONS.find((x) => x.value === o)!.label
</script>

<template>
  <section class="desk">
    <!-- 대기열: 숫자 카드 대신 남은 건수 하나와 얇은 줄 -->
    <aside class="queue" aria-label="오늘 검토할 거래">
      <p class="count serif">
        <span class="n">{{ left }}</span>
        <span class="unit">건 남음</span>
      </p>
      <ol>
        <li v-for="(c, i) in cases" :key="c.id">
          <button :class="{ on: i === index, done: reviews[c.id] }" @click="index = i">
            <span class="t">{{ hhmm(c.candidate.minute) }}</span>
            <span class="nm">{{ c.name }}</span>
            <span v-if="reviews[c.id]" class="mini-seal serif" :title="label(reviews[c.id].opinion)">審</span>
          </button>
        </li>
      </ol>
      <p class="keys">J · K 로 넘기기<br />1 · 2 · 3 으로 의견<br />Ctrl + Enter 로 저장</p>
    </aside>

    <div class="stage">
      <p class="dayline">
        {{ day.label }} 검토. 하루에 볼 수 있는 {{ day.k }}건 가운데 규칙이 {{ day.ruleTotal }}건을 잡았고,
        <template v-if="aiCount">규칙이 통과시킨 거래 중 AI가 {{ aiCount }}건을 다시 골랐습니다.</template>
        <template v-else>남은 여유가 없어 AI가 고른 거래는 없습니다.</template>
        <span class="demo">과거 거래 재생 시연</span>
      </p>

      <p v-if="overflow" class="over">규칙 경보만으로 처리량을 {{ overflow }}건 넘었습니다. 오늘은 규칙 경보부터 처리하세요.</p>

      <Transition name="page" mode="out-in">
        <article v-if="current" :key="current.id" class="case">
          <header class="head">
            <h1 class="headline serif">{{ current.headline }}</h1>
            <div class="score" title="검토 순서를 정하는 점수입니다. 확정 판정이 아닙니다.">
              <span class="v serif">{{ current.score.toFixed(2) }}</span>
              <span class="k">검토 우선순위</span>
            </div>
          </header>

          <p class="fact">
            {{ current.name }}. {{ hhmm(current.candidate.minute) }}에 계좌 {{ current.candidate.from }}에서
            {{ current.candidate.to }}로 {{ usd(current.candidate.usd) }}를 보냈습니다. 규칙은 이 거래를 통과시켰습니다.
            관계망 {{ current.cluster }}에 속합니다.
          </p>

          <div class="evidence">
            <BrushFlow :key="current.id" :candidate="current.candidate" :evidence="current.evidence" />
            <table class="tl">
              <caption>돈이 움직인 순서</caption>
              <tbody>
                <tr v-for="t in timeline" :key="t.id" :class="{ cand: t.id === current.candidate.id }">
                  <td class="t serif">{{ hhmm(t.minute) }}</td>
                  <td>{{ t.from }} → {{ t.to }}</td>
                  <td class="amt">{{ usd(t.usd) }}</td>
                  <td class="fmt">{{ t.format }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <p class="criteria">
            심사 기준에서는
            <template v-for="(cr, i) in allCriteria" :key="cr">
              <span :class="current.criteria.includes(cr) ? 'hit' : 'miss'">{{ CRITERIA[cr] }}</span
              ><template v-if="i < allCriteria.length - 1">, </template>
            </template>
            중 {{ current.criteria.map((x) => CRITERIA[x]).join('과 ') }}에 해당합니다.
          </p>

          <form class="decide" @submit.prevent="save">
            <div class="opts" role="radiogroup" aria-label="담당자 의견">
              <button
                v-for="o in OPINIONS"
                :key="o.value"
                type="button"
                role="radio"
                :aria-checked="opinion === o.value"
                :class="{ on: opinion === o.value }"
                @click="pick(o.value)"
              >
                <span class="key">{{ o.key }}</span>{{ o.label }}
              </button>
            </div>
            <label class="why">
              <span>사유</span>
              <textarea
                ref="reasonBox"
                v-model="reason"
                rows="2"
                placeholder="왜 이렇게 판단했는지 적어 주세요. 사유 없이는 저장되지 않습니다."
              />
            </label>
            <div class="send">
              <button type="submit" class="save" :disabled="!canSave">의견 저장</button>
              <p class="warn">고객에게 연락하기 전에 누설 위험을 확인하세요.</p>
            </div>
          </form>

          <div v-if="stamping" class="big-seal serif" aria-hidden="true">審</div>
        </article>

        <article v-else key="empty" class="empty">
          <h1 class="headline serif">오늘은 AI가 다시 고른 거래가 없습니다.</h1>
          <p class="fact">규칙 경보가 하루 처리량을 채웠습니다. 기존 규칙 경보부터 처리하세요.</p>
        </article>
      </Transition>

      <p v-if="cases.length && left === 0" class="finished serif">오늘 검토를 모두 마쳤습니다.</p>
    </div>
  </section>
</template>

<style scoped>
.desk {
  display: grid;
  grid-template-columns: 188px 1fr;
  height: 100%;
}

/* 대기열 */
.queue {
  display: flex;
  flex-direction: column;
  padding: 30px 18px 22px 24px;
  border-right: 1px solid var(--hair);
}

.count {
  margin: 0 0 22px;
  line-height: 1;
}

.count .n {
  font-size: 76px;
  font-weight: 900;
  letter-spacing: -0.04em;
}

.count .unit {
  display: block;
  margin-top: 6px;
  font-size: 16px;
  color: var(--ink-2);
}

.queue ol {
  margin: 0;
  padding: 0;
  list-style: none;
}

.queue li button {
  position: relative;
  display: grid;
  grid-template-columns: 52px 1fr auto;
  align-items: center;
  width: 100%;
  padding: 11px 0 11px 12px;
  border: 0;
  border-bottom: 1px solid var(--hair);
  background: none;
  text-align: left;
  cursor: pointer;
}

.queue li button .t {
  font-family: var(--serif);
  font-weight: 700;
}

.queue li button .nm {
  color: var(--ink-2);
}

.queue li button.on::before {
  content: '';
  position: absolute;
  left: 0;
  top: 9px;
  bottom: 9px;
  width: 4px;
  border-radius: 2px 1px 3px 1px;
  background: var(--seal);
}

.queue li button.done .t,
.queue li button.done .nm {
  color: var(--wash);
}

.mini-seal {
  --rot: -8deg;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1.6px solid var(--seal);
  border-radius: 3px;
  color: var(--seal);
  font-size: 13px;
  font-weight: 900;
  animation: stamp 0.4s var(--ease-stamp) both;
}

.keys {
  margin: auto 0 0;
  font-size: 12px;
  color: var(--wash);
  line-height: 1.8;
}

/* 한 장 */
.stage {
  position: relative;
  overflow-y: auto;
  padding: 30px clamp(28px, 5vw, 72px) 40px;
}

.dayline {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 14px;
  margin: 0 0 4px;
  max-width: 64em;
  font-size: 15px;
  color: var(--ink-2);
}

.demo {
  margin-left: auto;
  font-size: 12px;
  color: var(--wash);
}

.over {
  margin: 6px 0 0;
  font-weight: 600;
  color: var(--seal-deep);
}

.case,
.empty {
  position: relative;
  padding-top: 26px;
}

.head {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 28px;
  align-items: start;
}

.headline {
  margin: 0;
  max-width: 17em;
  font-size: clamp(34px, 3.9vw, 58px);
  font-weight: 900;
  line-height: 1.22;
  letter-spacing: -0.025em;
  animation: bleed 0.9s var(--ease-ink) both;
}

.score {
  --rot: -5deg;
  display: grid;
  justify-items: center;
  padding: 10px 14px 8px;
  border: 3px solid var(--seal);
  border-radius: 6px;
  color: var(--seal);
  animation: stamp 0.5s var(--ease-stamp) 0.45s both;
}

.score .v {
  font-size: 40px;
  font-weight: 900;
  line-height: 1;
}

.score .k {
  margin-top: 4px;
  font-size: 11px;
}

.fact {
  max-width: 46em;
  margin: 18px 0 0;
  font-size: 18px;
  color: var(--ink-2);
}

.evidence {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(280px, 1fr);
  gap: 28px;
  align-items: center;
  margin-top: 18px;
}

.tl {
  width: 100%;
  border-collapse: collapse;
  font-size: 15px;
}

.tl caption {
  padding-bottom: 8px;
  text-align: left;
  font-family: var(--serif);
  font-weight: 700;
}

.tl td {
  padding: 9px 10px 9px 0;
  border-top: 1px solid var(--hair);
  white-space: nowrap;
}

.tl .t {
  font-weight: 700;
}

.tl .amt {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.tl .fmt {
  color: var(--wash);
}

.tl tr.cand td {
  color: var(--seal-deep);
  font-weight: 700;
}

.criteria {
  margin: 14px 0 0;
  font-size: 17px;
}

.criteria .hit {
  font-weight: 700;
  border-bottom: 2px solid var(--ink);
}

.criteria .miss {
  color: var(--wash-2);
}

/* 판단 */
.decide {
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: 18px 22px;
  align-items: end;
  margin-top: 26px;
  padding-top: 22px;
  border-top: 2px solid var(--ink);
}

.opts {
  display: flex;
  gap: 8px;
}

.opts button {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 18px;
  border: 1.5px solid var(--ink);
  border-radius: 4px;
  background: var(--paper);
  font-size: 18px;
  font-weight: 600;
  cursor: pointer;
  transition:
    background 0.2s,
    color 0.2s;
}

.opts button .key {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 1px solid currentColor;
  border-radius: 3px;
  font-size: 12px;
}

.opts button.on {
  background: var(--ink);
  color: var(--paper);
}

.why {
  display: grid;
  gap: 4px;
  font-size: 13px;
  color: var(--ink-2);
}

.why textarea {
  width: 100%;
  padding: 10px 12px;
  border: 1.5px solid var(--wash-2);
  border-radius: 4px;
  background: #fff;
  font-size: 16px;
  resize: vertical;
}

.why textarea:focus {
  border-color: var(--ink);
  outline: none;
}

.send {
  display: grid;
  gap: 6px;
  justify-items: end;
}

.save {
  padding: 15px 26px;
  border: 0;
  border-radius: 4px;
  background: var(--seal);
  color: #fff;
  font-size: 18px;
  font-weight: 700;
  cursor: pointer;
}

.save:disabled {
  background: var(--wash-2);
  cursor: not-allowed;
}

.warn {
  margin: 0;
  font-size: 12px;
  color: var(--wash);
}

.big-seal {
  --rot: -9deg;
  position: absolute;
  right: 6%;
  top: 34%;
  display: grid;
  place-items: center;
  width: 168px;
  height: 168px;
  border: 7px solid var(--seal);
  border-radius: 10px;
  color: var(--seal);
  font-size: 112px;
  font-weight: 900;
  background: rgba(251, 250, 247, 0.6);
  animation: stamp 0.5s var(--ease-stamp) both;
  pointer-events: none;
}

.finished {
  margin-top: 28px;
  font-size: 22px;
  font-weight: 700;
}

/* 종이 넘기기 */
.page-enter-active,
.page-leave-active {
  transition:
    opacity 0.32s var(--ease-ink),
    transform 0.42s var(--ease-ink);
}

.page-enter-from {
  opacity: 0;
  transform: translateX(60px);
}

.page-leave-to {
  opacity: 0;
  transform: translateX(-60px) rotate(-0.6deg);
}

@media (max-width: 1100px) {
  .evidence {
    grid-template-columns: 1fr;
  }
  .decide {
    grid-template-columns: 1fr;
  }
  .send {
    justify-items: start;
  }
}
</style>
