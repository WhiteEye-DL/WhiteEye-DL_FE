import { useSyncExternalStore } from 'react'

/** 어두운 화면이 기본이고, 밝은 화면은 사용자가 고른 때만 쓴다 */
export type Theme = 'dark' | 'light'

const KEY = 'whiteeye.theme'
const listeners = new Set<() => void>()

let current: Theme = read()

function read(): Theme {
  try { return window.localStorage.getItem(KEY) === 'light' ? 'light' : 'dark' } catch { return 'dark' }
}

export function getTheme(): Theme {
  return current
}

export function setTheme(next: Theme) {
  current = next
  try { window.localStorage.setItem(KEY, next) } catch { /* 저장 못 해도 이번 화면에서는 적용 */ }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** 지금 화면 밝기. CSS는 셸의 data-theme으로, 캔버스처럼 색을 직접 칠하는 곳은 이 값으로 고른다 */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, getTheme)
}
