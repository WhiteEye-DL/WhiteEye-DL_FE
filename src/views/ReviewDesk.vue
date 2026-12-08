<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import BrushFlow from '../components/BrushFlow.vue'
import { CRITERIA, DAYS, OPINIONS, hhmm, historyOf, money, queueOf, usd } from '../data/sample'
import { record, reviewLog, seen } from '../store/reviews'
import type { Criterion, Opinion, QueueItem, Review } from '../types'

/** 今 오늘 검토 — 왼쪽 목록(S-01) + 오른쪽 상세 · 판단(S-02) */
const props = defineProps<{ dayKey: string; focusCase: string | null }>()

const dayKey = ref(props.dayKey)
watch(
  () => props.dayKey,
  (k) => (dayKey.value = k),
)
const day = computed(() => DAYS.find((d) => d.key === dayKey.value) ?? DAYS[0])
const all = computed(() => queueOf(day.value))
const aiTotal = computed(() => day.value.cases.length)
const overflow = computed(() => Math.max(0, day.value.ruleTotal - day.value.k))
const load = computed(() => day.value.ruleTotal + aiTotal.value)

// 거래별 마지막 의견 (기록 전체는 store/reviews.ts에 쌓인다)
const reviews = computed<Record<string, Review>>(() =>
  Object.fromEntries(Object.entries(reviewLog).map(([id, log]) => [id, log[log.length - 1]])),
)
const done = computed(() => day.value.cases.filter((c) => reviews.value[c.id]).length)
const left = computed(() => aiTotal.value - done.value)

type Filter = 'all' | 'ai' | 'rule' | 'todo'
const filter = ref<Filter>(day.value.cases.length ? 'ai' : 'all')
const sort = ref<'score' | 'time'>('score')
const grouped = ref(false)

const filters = computed<{ key: Filter; label: string; n: number }[]>(() => [
  { key: 'ai', label: 'AI가 다시 고른 거래', n: aiTotal.value },
  { key: 'rule', label: '규칙 경보', n: day.value.rules.length },
  { key: 'todo', label: '아직 안 본 AI 후보', n: day.value.cases.filter((c) => !reviews.value[c.id]).length },
  { key: 'all', label: '전체', n: all.value.length },
])

const list = computed(() => {
  let xs = all.value
  if (filter.value === 'ai') xs = xs.filter((x) => x.kind === 'ai')
  if (filter.value === 'rule') xs = xs.filter((x) => x.kind === 'rule')
  if (filter.value === 'todo') xs = xs.filter((x) => x.kind === 'ai' && !reviews.value[x.id])
  const q = query.value.trim()
  if (q) xs = xs.filter((x) => matches(x, q))
  const byScore = (a: QueueItem, b: QueueItem) => {
    if (a.kind !== b.kind) return a.kind === 'ai' ? -1 : 1
    if (a.kind === 'ai' && b.kind === 'ai') return b.score - a.score
    return a.minute - b.minute
  }
  const byTime = (a: QueueItem, b: QueueItem) => a.minute - b.minute
  const sorted = [...xs].sort(sort.value === 'score' ? byScore : byTime)
  if (!grouped.value) return sorted
  const key = (x: QueueItem) => (x.kind === 'ai' ? x.cluster : '~')
  return sorted.sort((a, b) => key(a).localeCompare(key(b), 'en', { numeric: true }))
})

// 계좌번호 · 금액 · 규칙 번호로 찾기 (AI 후보는 돈 흐름에 나온 계좌까지 본다)
const query = ref('')
const searchBox = ref<HTMLInputElement | null>(null)
function accountsOf(x: QueueItem): string[] {
  if (x.kind === 'rule') return [x.data.txn.from, x.data.txn.to]
  return [x.data.candidate, ...x.data.evidence].flatMap((t) => [t.from, t.to])
}
function matches(x: QueueItem, q: string) {
  const digits = q.replace(/[,\s달러$]/g, '')
  if (accountsOf(x).some((a) => a.includes(q))) return true
  if (digits && /^\d+$/.test(digits) && String(Math.round(x.usd)).includes(digits)) return true
  return x.kind === 'rule' && x.rule.toLowerCase().includes(q.toLowerCase())
}
function findAccount(a: string) {
  query.value = a
}
// 찾을 때는 탭과 상관없이 전체에서 찾는다
watch(query, (q, old) => {
  if (q.trim() && !old.trim()) filter.value = 'all'
})

const selectedId = ref<string | null>(null)
const selected = computed(() => all.value.find((x) => x.id === selectedId.value) ?? null)

watch(
  () => [dayKey.value, props.focusCase] as const,
  ([, focus]) => {
    filter.value = day.value.cases.length ? 'ai' : 'all'
    selectedId.value = focus ?? list.value[0]?.id ?? null
  },
  { immediate: true },
)

const listEl = ref<HTMLElement | null>(null)
function select(id: string | undefined) {
  if (!id) return
  selectedId.value = id
  nextTick(() => listEl.value?.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' }))
}

function move(step: number) {
  const i = list.value.findIndex((x) => x.id === selectedId.value)
  select(list.value[Math.min(list.value.length - 1, Math.max(0, i + step))]?.id)
}

// 처음 여는 건만 붓 획을 그리고, 다시 보거나 빠르게 넘길 때는 바로 보여 준다
const firstLook = ref(true)
watch(selectedId, (id, old) => {
  firstLook.value = !!id && !seen.has(id)
  if (old) seen.add(old)
  const saved = id ? reviews.value[id] : undefined
  opinion.value = saved?.opinion ?? null
  reason.value = saved?.reason ?? ''
})

const opinion = ref<Opinion | null>(null)
const reason = ref('')
const reasonBox = ref<HTMLTextAreaElement | null>(null)
const justSaved = ref<string | null>(null)
const canSave = computed(
  () => selected.value?.kind === 'ai' && opinion.value !== null && reason.value.trim().length > 0 && changed.value,
)

function choose(o: Opinion) {
  if (selected.value?.kind !== 'ai') return
  opinion.value = o
  nextTick(() => reasonBox.value?.focus())
}

function save() {
  const s = selected.value
  if (!s || !canSave.value || !opinion.value) return
  const kind = record(s.id, opinion.value, reason.value.trim())
  justSaved.value = s.id
  window.setTimeout(() => {
    justSaved.value = null
    // 고친 의견이면 그 자리에 머문다. 처음 저장했을 때만 다음 건으로 넘어간다
    if (kind === 'edit') return
    const order = list.value.filter((x) => x.kind === 'ai')
    const at = order.findIndex((x) => x.id === s.id)
    const next = order.slice(at + 1).find((x) => !reviews.value[x.id]) ?? order.find((x) => !reviews.value[x.id])
    if (next) select(next.id)
  }, 650)
}

function onKey(e: KeyboardEvent) {
  const tag = (e.target as HTMLElement)?.tagName
  const typing = tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT'
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault()
    save()
    return
  }
  if (e.key === 'Escape' && typing) {
    if (e.target === searchBox.value) query.value = ''
    ;(e.target as HTMLElement).blur()
    return
  }
  if (typing) return
  if (e.key === '/') {
    e.preventDefault()
    searchBox.value?.focus()
    return
  }
  const o = OPINIONS.find((x) => x.key === e.key)
  if (o) {
    e.preventDefault()
    choose(o.value)
  } else if (e.key === 'j' || e.key === 'ArrowDown') {
    e.preventDefault()
    move(1)
  } else if (e.key === 'k' || e.key === 'ArrowUp') {
    e.preventDefault()
    move(-1)
  }
}

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const allCriteria: Criterion[] = [1, 2, 3, 4]
const aiCase = computed(() => (selected.value?.kind === 'ai' ? selected.value.data : null))
const ruleAlert = computed(() => (selected.value?.kind === 'rule' ? selected.value.data : null))
const txn = computed(() => aiCase.value?.candidate ?? ruleAlert.value?.txn ?? null)
const timeline = computed(() =>
  aiCase.value ? [aiCase.value.candidate, ...aiCase.value.evidence].sort((a, b) => a.minute - b.minute) : [],
)
const sameCluster = computed(() =>
  aiCase.value ? day.value.cases.filter((c) => c.cluster === aiCase.value!.cluster).length : 0,
)
function historyLine(account: string) {
  const h = historyOf(account)
  const alerts = h.pastAlerts ? `지난 경보 ${h.pastAlerts}회 (제외 ${h.pastExcluded}회).` : '지난 경보 없음.'
  return [`${h.firstSeen}부터 보임.`, alerts, h.note ? `${h.note}.` : ''].filter(Boolean).join(' ')
}
function rowDesc(x: QueueItem) {
  if (x.kind === 'rule') return x.data.text
  const crit = x.data.criteria.map((c) => CRITERIA[c]).join(', ')
  return `${crit}. 관계망 ${x.cluster}`
}
const opinionOf = (o: Opinion) => OPINIONS.find((x) => x.value === o)!
const history = computed(() => (selected.value ? (reviewLog[selected.value.id] ?? []) : []))
const savedBefore = computed(() => !!(selected.value && reviews.value[selected.value.id]))
const changed = computed(() => {
  const last = selected.value ? reviews.value[selected.value.id] : undefined
  return !last || last.opinion !== opinion.value || last.reason !== reason.value.trim()
})
const clock = (iso: string) => new Date(iso).toTimeString().slice(0, 5)
</script>

<template>
  <section class="desk">
    <!-- 목록 -->
    <aside class="side" aria-label="오늘 검토할 거래">
      <header class="sum">
        <div class="date" role="tablist" aria-label="날짜">
          <button
            v-for="d in DAYS"
            :key="d.key"
            role="tab"
            class="serif"
            :aria-selected="d.key === dayKey"
            :class="{ on: d.key === dayKey }"
            @click="dayKey = d.key"
          >
            {{ d.label }}
          </button>
        </div>
        <p class="basis">24시 마감 기준 확정 목록입니다. 거래 흐름 화면의 숫자는 재생 시각까지 본 잠정치입니다.</p>
        <div v-if="aiTotal" class="prog" :class="{ fin: !left }">
          <p class="pline">
            <template v-if="left">
              AI 후보 <b class="serif">{{ aiTotal }}</b>건 중 <b class="serif">{{ done }}</b>건 검토, 남은
              <b class="serif red">{{ left }}</b>건
            </template>
            <template v-else>오늘 AI 후보 {{ aiTotal }}건을 모두 검토했습니다.</template>
          </p>
          <div class="pbar" role="progressbar" :aria-valuenow="done" aria-valuemin="0" :aria-valuemax="aiTotal">
            <span :style="{ width: `${(done / aiTotal) * 100}%` }" />
          </div>
        </div>
        <p class="line">
          규칙 경보 <b>{{ day.ruleTotal }}</b>건, AI가 다시 고른 거래 <b>{{ aiTotal }}</b>건
        </p>
        <div class="gauge" :title="`하루 처리량 ${day.k}건 중 ${load}건`">
          <span class="rule" :style="{ width: `${Math.min(100, (day.ruleTotal / day.k) * 100)}%` }" />
          <span class="ai" :style="{ width: `${Math.min(100 - Math.min(100, (day.ruleTotal / day.k) * 100), (aiTotal / day.k) * 100)}%` }" />
        </div>
        <p class="cap">
          하루 처리량 {{ day.k }}건 중 {{ Math.min(load, day.k) }}건
          <span v-if="overflow" class="over">규칙 경보가 {{ overflow }}건 넘침. 오늘은 AI 후보 없음</span>
        </p>
      </header>

      <div class="tools">
        <div class="tabs" role="tablist">
          <button
            v-for="f in filters"
            :key="f.key"
            role="tab"
            :aria-selected="filter === f.key"
            :class="{ on: filter === f.key }"
            @click="filter = f.key"
          >
            {{ f.label }} <span>{{ f.n }}</span>
          </button>
        </div>
        <div class="find">
          <input
            ref="searchBox"
            v-model="query"
            type="search"
            aria-label="계좌번호, 금액, 규칙 번호로 찾기"
            placeholder="계좌번호, 금액, 규칙 번호로 찾기"
          />
          <kbd v-if="!query">/</kbd>
          <button v-else type="button" class="clear" @click="query = ''">지우기</button>
        </div>
        <p v-if="query.trim()" class="found">「{{ query.trim() }}」 {{ list.length }}건</p>
        <div class="opts">
          <label>
            정렬
            <select v-model="sort">
              <option value="score">우선순위</option>
              <option value="time">시각</option>
            </select>
          </label>
          <label class="chk"><input v-model="grouped" type="checkbox" /> 관계망끼리 모으기</label>
        </div>
      </div>

      <div ref="listEl" class="rows" role="listbox" aria-label="거래 목록">
        <div class="thead" aria-hidden="true">
          <span>구분</span><span>시각</span><span class="r">금액(달러)</span><span class="r">우선순위 / 규칙</span><span />
        </div>
        <button
          v-for="x in list"
          :key="x.id"
          :data-id="x.id"
          role="option"
          :aria-selected="x.id === selectedId"
          class="row"
          :class="{ on: x.id === selectedId, done: reviews[x.id], ai: x.kind === 'ai' }"
          @click="select(x.id)"
        >
          <span class="src">{{ x.kind === 'ai' ? 'AI 후보' : '규칙' }}</span>
          <span class="t">{{ hhmm(x.minute) }}</span>
          <span class="amt">{{ money(x.usd) }}</span>
          <span class="tag">{{ x.kind === 'ai' ? x.score.toFixed(2) : x.rule }}</span>
          <span class="st">
            <i
              v-if="reviews[x.id]"
              class="mini serif"
              :class="reviews[x.id].opinion"
              :title="opinionOf(reviews[x.id].opinion).label"
              :aria-label="opinionOf(reviews[x.id].opinion).label"
              >{{ opinionOf(reviews[x.id].opinion).mark }}</i
            >
          </span>
          <span class="desc">{{ rowDesc(x) }}</span>
        </button>
        <p v-if="!list.length" class="none">
          이 조건에 맞는 거래가 없습니다.
          <button v-if="query" type="button" class="clear" @click="query = ''">찾기 지우기</button>
        </p>
      </div>
      <p class="keys">J K 이동 &nbsp; 1 2 3 의견 &nbsp; Ctrl+Enter 저장 &nbsp; / 찾기</p>
    </aside>

    <!-- 상세 -->
    <div class="detail">
      <p class="demo">과거 거래 재생 시연. 점수는 검토 우선순위이며 확정 판정이 아닙니다.</p>

      <div v-if="selected && txn" :key="selected.id" class="body">
        <header class="facts">
          <div class="money">
            <span class="n serif">{{ money(txn.usd) }}</span><span class="u">달러</span>
          </div>
          <div class="cell">
            <span class="k">시각</span><span class="v serif">{{ hhmm(txn.minute) }}</span>
          </div>
          <div class="cell">
            <span class="k">보낸 계좌 → 받은 계좌</span><span class="v serif">{{ txn.from }} → {{ txn.to }}</span>
          </div>
          <div class="cell">
            <span class="k">방식</span><span class="v">{{ txn.format }}</span>
          </div>
          <div v-if="aiCase" class="seal" title="검토 순서를 정하는 점수입니다. 확정 판정이 아닙니다.">
            <span class="v serif">{{ aiCase.score.toFixed(2) }}</span>
            <span class="k">검토 우선순위</span>
          </div>
          <div v-if="justSaved === selected.id" class="stamp serif" aria-hidden="true">審</div>
        </header>

        <template v-if="aiCase">
          <p class="why">
            규칙은 통과했고 AI가 다시 고른 거래입니다. 관계망 <b>{{ aiCase.cluster }}</b>에 오늘 {{ sameCluster }}건이
            있습니다. <span class="sum2">요약: {{ aiCase.headline }}</span>
          </p>
          <ul class="crit" aria-label="심사 기준">
            <li v-for="cr in allCriteria" :key="cr" :class="aiCase.criteria.includes(cr) ? 'hit' : 'miss'">
              <span class="mark">{{ aiCase.criteria.includes(cr) ? '해당' : '아님' }}</span>{{ CRITERIA[cr] }}
            </li>
          </ul>

          <div class="evidence">
            <BrushFlow :candidate="aiCase.candidate" :evidence="aiCase.evidence" :instant="!firstLook" />
            <table class="tl">
              <caption>돈이 움직인 순서</caption>
              <tbody>
                <tr v-for="t in timeline" :key="t.id" :class="{ cand: t.id === aiCase.candidate.id }">
                  <td class="t serif">{{ hhmm(t.minute) }}</td>
                  <td>{{ t.from }} → {{ t.to }}</td>
                  <td class="amt">{{ usd(t.usd) }}</td>
                  <td class="fmt">{{ t.format }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <p v-else-if="ruleAlert" class="why">
          모의 규칙 <b>{{ ruleAlert.rule }}</b>가 잡은 거래입니다({{ ruleAlert.text }}). 규칙 경보는 기존 시스템에서
          처리하며, 여기서는 AI 후보와 비교하려고 보여 줍니다.
        </p>

        <section class="hist" aria-label="계좌의 지난 기록">
          <h2 class="serif">계좌의 지난 기록</h2>
          <dl>
            <template v-for="a in [txn.from, txn.to]" :key="a">
              <dt class="serif">{{ a }}</dt>
              <dd>
                {{ historyLine(a) }}
                <button type="button" class="link" @click="findAccount(a)">오늘 목록에서 찾기</button>
              </dd>
            </template>
          </dl>
        </section>

        <section v-if="history.length" class="log" aria-label="의견 기록">
          <h2 class="serif">의견 기록</h2>
          <ol>
            <li v-for="(r, i) in history" :key="r.savedAt + i" :class="{ old: i < history.length - 1 }">
              <span class="when serif">{{ clock(r.savedAt) }}</span>
              <span class="who">{{ r.by }}</span>
              <b>{{ opinionOf(r.opinion).label }}</b>
              <span class="rs">{{ r.reason }}</span>
              <span v-if="i > 0" class="ed">고침</span>
            </li>
          </ol>
        </section>
      </div>
      <p v-else class="pick serif">왼쪽 목록에서 거래를 고르세요.</p>

      <!-- 판단: 화면 아래에 늘 고정 -->
      <form v-if="aiCase" class="decide" @submit.prevent="save">
        <div class="ops" role="radiogroup" aria-label="담당자 의견">
          <button
            v-for="o in OPINIONS"
            :key="o.value"
            type="button"
            role="radio"
            :aria-checked="opinion === o.value"
            :class="{ on: opinion === o.value }"
            @click="choose(o.value)"
          >
            <span class="key">{{ o.key }}</span>{{ o.label }}
          </button>
        </div>
        <textarea
          ref="reasonBox"
          v-model="reason"
          rows="2"
          aria-label="사유"
          placeholder="사유 (필수). 왜 이렇게 판단했는지 적어 주세요."
        />
        <button type="submit" class="save" :disabled="!canSave">{{ savedBefore ? '고친 의견 저장' : '의견 저장' }}</button>
        <p class="warn" role="note">
          <span class="ju serif" aria-hidden="true">注</span>
          고객에게 연락하기 전에 누설 위험을 확인하세요. 의심거래를 검토하거나 보고한 사실은 고객에게 알리면 안 됩니다.
        </p>
      </form>
      <p v-else-if="ruleAlert" class="decide note">규칙 경보는 기존 시스템에서 처리합니다.</p>
    </div>
  </section>
</template>

<style scoped>
.desk {
  display: grid;
  grid-template-columns: minmax(340px, 400px) 1fr;
  height: 100%;
}

/* ── 목록 ── */
.side {
  display: grid;
  grid-template-rows: auto auto 1fr auto;
  min-height: 0;
  background: var(--paper-deep);
}

.sum {
  padding: 20px 20px 12px;
}

.date {
  display: flex;
  gap: 14px;
  align-items: baseline;
}

.date button {
  padding: 0;
  border: 0;
  background: none;
  font-size: 18px;
  font-weight: 700;
  color: var(--wash);
  cursor: pointer;
}

.date button.on {
  font-size: 26px;
  font-weight: 900;
  color: var(--ink);
}

.basis {
  margin: 4px 0 10px;
  font-size: 12px;
  color: var(--ink-2);
}

.prog {
  margin-bottom: 12px;
}

.pline {
  margin: 0 0 6px;
  font-size: 15px;
}

.pline b {
  font-size: 22px;
}

.pline b.red {
  color: var(--seal-deep);
}

.pbar {
  height: 8px;
  border-radius: 4px;
  background: #e2ddd1;
  overflow: hidden;
}

.pbar span {
  display: block;
  height: 100%;
  background: var(--ink);
  transition: width 0.5s var(--ease-ink);
}

.prog.fin .pline {
  font-family: var(--serif);
  font-weight: 700;
}

.prog.fin .pbar span {
  background: var(--seal);
}

.line {
  margin: 0 0 6px;
  font-size: 13px;
  color: var(--ink-2);
}

.line b {
  font-family: var(--serif);
}

.gauge {
  display: flex;
  height: 6px;
  background: var(--paper-deep);
  border-radius: 3px;
  overflow: hidden;
}

.gauge .rule {
  background: var(--ink);
}

.gauge .ai {
  background: var(--seal);
}

.cap {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--wash);
}

.cap .over {
  display: block;
  margin-top: 2px;
  font-weight: 700;
  color: var(--seal-deep);
}

.tools {
  padding: 0 20px 8px;
  border-bottom: 1px solid var(--hair);
}

.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
}

.tabs button {
  padding: 6px 0;
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  font-size: 14px;
  color: var(--ink-2);
  cursor: pointer;
}

.tabs button span {
  color: var(--wash);
  font-variant-numeric: tabular-nums;
}

.tabs button.on {
  border-color: var(--ink);
  color: var(--ink);
  font-weight: 700;
}

.opts {
  display: flex;
  gap: 16px;
  margin-top: 8px;
  font-size: 13px;
  color: var(--ink-2);
}

.opts select {
  margin-left: 4px;
  padding: 2px 4px;
  border: 1px solid var(--wash-2);
  border-radius: 3px;
  background: var(--paper);
  font: inherit;
}

.chk {
  display: flex;
  align-items: center;
  gap: 4px;
}

.rows {
  overflow-y: auto;
  min-height: 0;
}

.thead {
  position: sticky;
  top: 0;
  z-index: 1;
  display: grid;
  grid-template-columns: 52px 50px 1fr 92px 24px;
  gap: 6px;
  padding: 6px 14px 6px 20px;
  border-bottom: 1px solid var(--wash-2);
  background: var(--paper-deep);
  font-size: 12px;
  color: var(--wash);
}

.thead .r {
  text-align: right;
}

.row {
  position: relative;
  display: grid;
  grid-template-columns: 52px 50px 1fr 92px 24px;
  align-items: center;
  gap: 2px 6px;
  width: 100%;
  padding: 8px 14px 8px 20px;
  border: 0;
  border-bottom: 1px solid #e2ddd1;
  background: none;
  font-size: 14px;
  text-align: left;
  cursor: pointer;
}

.row:hover {
  background: rgba(255, 255, 255, 0.55);
}

.row.on {
  background: #fff;
}

.row.on::before {
  content: '';
  position: absolute;
  left: 0;
  top: 6px;
  bottom: 6px;
  width: 4px;
  border-radius: 1px 3px 2px 1px;
  background: var(--seal);
}

.row .src {
  font-size: 12px;
  color: var(--wash);
}

.row.ai .src {
  color: var(--seal-deep);
  font-weight: 700;
}

.row .t {
  font-family: var(--serif);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.row .amt {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.row .tag {
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--ink-2);
}

.row.ai .tag {
  font-weight: 700;
  color: var(--ink);
}

.row .desc {
  grid-column: 2 / -1;
  overflow: hidden;
  font-size: 12px;
  color: var(--wash);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.row.done .t,
.row.done .amt,
.row.done .tag {
  color: var(--wash);
  font-weight: 400;
}

.mini {
  --rot: -8deg;
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border: 1.5px solid var(--seal);
  border-radius: 3px;
  color: var(--seal);
  font-style: normal;
  font-size: 11px;
  font-weight: 900;
  animation: stamp 0.35s var(--ease-stamp) both;
}

.mini.investigate {
  border-color: var(--ink);
  color: var(--ink);
}

.mini.exclude {
  border-color: var(--wash);
  color: var(--wash);
}

.none {
  padding: 20px;
  color: var(--wash);
}

.keys {
  margin: 0;
  padding: 8px 20px;
  border-top: 1px solid var(--hair);
  font-size: 12px;
  color: var(--wash);
}

/* ── 상세 ── */
.detail {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-rows: auto 1fr auto;
  min-height: 0;
  border-left: 1px solid var(--wash-2);
  background: #fff;
  box-shadow: -14px 0 28px -18px rgba(10, 10, 10, 0.28);
}

.demo {
  margin: 0;
  padding: 10px 32px 0;
  font-size: 12px;
  color: var(--wash);
}

.body {
  overflow-y: auto;
  min-height: 0;
  padding: 10px 32px 20px;
  animation: fade 0.18s ease-out;
}

@keyframes fade {
  from {
    opacity: 0.4;
  }
}

.facts {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 10px 34px;
  padding-bottom: 14px;
  border-bottom: 2px solid var(--ink);
}

.money .n {
  font-size: clamp(44px, 4.4vw, 64px);
  font-weight: 900;
  line-height: 1;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}

.money .u {
  margin-left: 4px;
  font-size: 18px;
  color: var(--ink-2);
}

.cell {
  display: grid;
  gap: 2px;
}

.cell .k {
  font-size: 12px;
  color: var(--wash);
}

.cell .v {
  font-size: 24px;
  font-weight: 700;
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
}

.cell .v:not(.serif) {
  font-size: 18px;
  font-weight: 500;
}

.seal {
  --rot: -5deg;
  display: grid;
  justify-items: center;
  margin-left: auto;
  padding: 8px 12px 6px;
  border: 3px solid var(--seal);
  border-radius: 6px;
  color: var(--seal);
  transform: rotate(-5deg);
}

.seal .v {
  font-size: 32px;
  font-weight: 900;
  line-height: 1;
}

.seal .k {
  margin-top: 3px;
  font-size: 12px;
}

.stamp {
  --rot: -10deg;
  position: absolute;
  right: 130px;
  top: -6px;
  display: grid;
  place-items: center;
  width: 92px;
  height: 92px;
  border: 5px solid var(--seal);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.88);
  color: var(--seal);
  font-size: 62px;
  font-weight: 900;
  animation: stamp 0.4s var(--ease-stamp) both;
}

.why {
  max-width: 62em;
  margin: 14px 0 0;
  font-size: 16px;
  color: var(--ink-2);
}

.why b {
  color: var(--ink);
}

.sum2 {
  display: block;
  margin-top: 2px;
  color: var(--wash);
  font-size: 14px;
}

.crit {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 22px;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
  font-size: 16px;
}

.crit .mark {
  margin-right: 6px;
  font-size: 12px;
}

.crit .hit {
  font-weight: 700;
}

.crit .hit .mark {
  color: var(--seal-deep);
}

.crit .miss {
  color: var(--wash);
}

.evidence {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(300px, 1fr);
  gap: 24px;
  align-items: center;
  margin-top: 6px;
}

.evidence :deep(.flow) {
  max-height: 290px;
}

.tl {
  width: 100%;
  border-collapse: collapse;
  font-size: 15px;
}

.tl caption {
  padding-bottom: 6px;
  text-align: left;
  font-family: var(--serif);
  font-weight: 700;
}

.tl td {
  padding: 7px 10px 7px 0;
  border-top: 1px solid var(--hair);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.tl .t {
  font-weight: 700;
}

.tl .amt {
  text-align: right;
}

.tl .fmt {
  color: var(--wash);
}

.tl tr.cand td {
  color: var(--seal-deep);
  font-weight: 700;
}

.hist {
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid var(--hair);
}

.hist h2 {
  margin: 0 0 6px;
  font-size: 16px;
}

.hist dl {
  display: grid;
  grid-template-columns: 56px 1fr;
  gap: 4px 12px;
  margin: 0;
  font-size: 15px;
}

.hist dt {
  font-weight: 700;
}

.hist dd {
  margin: 0;
  color: var(--ink-2);
}

.log {
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid var(--hair);
}

.log h2 {
  margin: 0 0 6px;
  font-size: 16px;
}

.log ol {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 15px;
}

.log li {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  align-items: baseline;
}

.log li.old {
  color: var(--wash);
}

.log li.old b {
  font-weight: 500;
  text-decoration: line-through;
}

.log .when {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.log .who {
  font-size: 13px;
  color: var(--ink-2);
}

.log .ed {
  font-size: 12px;
  font-weight: 700;
  color: var(--seal-deep);
}

.pick {
  align-self: center;
  justify-self: center;
  font-size: 22px;
  color: var(--wash);
}

/* 판단 막대 */
.decide {
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: 14px;
  align-items: center;
  margin: 0;
  padding: 12px 32px;
  border-top: 1px solid var(--wash-2);
  background: var(--paper);
  box-shadow: 0 -10px 20px -16px rgba(10, 10, 10, 0.22);
}

.decide.note {
  display: block;
  color: var(--wash);
  font-size: 14px;
}

.ops {
  display: flex;
  gap: 6px;
}

.ops button {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 11px 14px;
  border: 1.5px solid var(--ink);
  border-radius: 4px;
  background: #fff;
  font-size: 16px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.ops .key {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border: 1px solid currentColor;
  border-radius: 3px;
  font-size: 11px;
}

.ops button.on {
  background: var(--ink);
  color: var(--paper);
}

.decide textarea {
  width: 100%;
  min-width: 160px;
  padding: 8px 10px;
  border: 1.5px solid var(--wash-2);
  border-radius: 4px;
  background: #fff;
  font-size: 15px;
  resize: none;
}

.decide textarea:focus {
  border-color: var(--ink);
  outline: none;
}


.save {
  padding: 12px 22px;
  border: 0;
  border-radius: 4px;
  background: var(--seal);
  color: #fff;
  font-size: 16px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
}

.save:disabled {
  background: var(--wash-2);
  cursor: not-allowed;
}

.warn {
  grid-column: 1 / -1;
  display: flex;
  gap: 8px;
  align-items: center;
  margin: -4px 0 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--seal-deep);
}

.ju {
  display: grid;
  place-items: center;
  flex: none;
  width: 20px;
  height: 20px;
  border: 1.5px solid currentColor;
  border-radius: 3px;
  font-size: 12px;
  font-weight: 900;
}

.find {
  position: relative;
  margin-top: 8px;
}

.find input {
  width: 100%;
  padding: 7px 64px 7px 10px;
  border: 1.5px solid var(--wash-2);
  border-radius: 4px;
  background: #fff;
  font: inherit;
  font-size: 14px;
}

.find input:focus {
  border-color: var(--ink);
  outline: none;
}

.find kbd {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  padding: 0 6px;
  border: 1px solid var(--wash-2);
  border-radius: 3px;
  font: 12px var(--sans);
  color: var(--wash);
}

.find .clear {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
}

.clear,
.link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: 13px;
  color: var(--ink-2);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.link {
  margin-left: 6px;
  color: var(--wash);
}

.found {
  margin: 6px 0 0;
  font-size: 13px;
  font-weight: 700;
}

@media (max-width: 1280px) {
  .evidence {
    grid-template-columns: 1fr;
  }
  .ops button {
    padding: 10px 10px;
    font-size: 15px;
  }
}
</style>
