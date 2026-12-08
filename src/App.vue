<script setup lang="ts">
import { ref } from 'vue'
import FlowScroll from './views/FlowScroll.vue'
import ReviewDesk from './views/ReviewDesk.vue'

type Screen = 'flow' | 'today'

const screen = ref<Screen>('flow')
const dayKey = ref('2022-09-09')
const focusCase = ref<string | null>(null)

const menu: { key: Screen | 'log' | 'decide'; char: string; label: string; ready: boolean }[] = [
  { key: 'flow', char: '流', label: '거래 흐름', ready: true },
  { key: 'today', char: '今', label: '오늘 검토', ready: true },
  { key: 'log', char: '記', label: '지난 기록', ready: false },
  { key: 'decide', char: '決', label: '보고책임자', ready: false },
]

function go(key: string) {
  if (key === 'flow' || key === 'today') screen.value = key
}

function openReview(day: string, caseId: string | null) {
  dayKey.value = day
  focusCase.value = caseId
  screen.value = 'today'
}
</script>

<template>
  <div class="shell">
    <nav class="rail" aria-label="메뉴">
      <img class="mark" src="/logo.svg" alt="WhiteEye" width="44" height="44" />
      <button
        v-for="item in menu"
        :key="item.key"
        class="item"
        :class="{ on: item.key === screen }"
        :disabled="!item.ready"
        :title="item.ready ? item.label : `${item.label} (준비 중)`"
        @click="go(item.key)"
      >
        <span class="char serif">{{ item.char }}</span>
        <span class="label">{{ item.label }}</span>
      </button>
      <p class="role">담당자로 보는 중</p>
    </nav>

    <main class="page">
      <Transition name="turn" mode="out-in">
        <FlowScroll v-if="screen === 'flow'" key="flow" @open-review="openReview" />
        <ReviewDesk v-else key="today" :day-key="dayKey" :focus-case="focusCase" />
      </Transition>
    </main>
  </div>
</template>

<style scoped>
.shell {
  display: grid;
  grid-template-columns: 92px 1fr;
  height: 100%;
}

.rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 22px 0 18px;
  border-right: 1px solid var(--hair);
}

.mark {
  margin-bottom: 22px;
}

.item {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 2px;
  width: 76px;
  padding: 10px 0;
  border: 0;
  background: none;
  cursor: pointer;
  color: var(--ink-2);
}

.item:disabled {
  cursor: default;
  color: var(--wash-2);
}

.char {
  font-size: 30px;
  font-weight: 700;
  line-height: 1.1;
}

.label {
  font-size: 12px;
  letter-spacing: -0.01em;
}

/* 지금 화면: 붓으로 그은 빨간 획 */
.item.on {
  color: var(--ink);
}

.item.on::before {
  content: '';
  position: absolute;
  left: -8px;
  top: 14px;
  bottom: 14px;
  width: 4px;
  border-radius: 3px 1px 4px 2px;
  background: var(--seal);
  transform-origin: top;
  animation: stroke 0.45s var(--ease-ink);
}

@keyframes stroke {
  from {
    transform: scaleY(0);
  }
}

.role {
  margin: auto 0 0;
  font-size: 11px;
  color: var(--wash);
  writing-mode: vertical-rl;
  letter-spacing: 0.08em;
}

.page {
  position: relative;
  overflow: hidden;
}

.turn-enter-active,
.turn-leave-active {
  transition:
    opacity 0.35s var(--ease-ink),
    transform 0.45s var(--ease-ink);
}

.turn-enter-from {
  opacity: 0;
  transform: translateX(28px);
}

.turn-leave-to {
  opacity: 0;
  transform: translateX(-28px);
}
</style>
