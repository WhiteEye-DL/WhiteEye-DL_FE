import { useSyncExternalStore } from 'react'

export const screens = ['flow', 'today', 'report', 'ops'] as const
export type Screen = (typeof screens)[number]

function subscribe(listener: () => void) {
  window.addEventListener('hashchange', listener)
  return () => window.removeEventListener('hashchange', listener)
}

function getHash() {
  return window.location.hash
}

export function screenHref(screen: Screen, caseId?: string | null, day?: string) {
  const target = caseId ? '/' + encodeURIComponent(caseId) : ''
  const query = day ? '?' + new URLSearchParams({ day }) : ''
  return '#/' + screen + target + query
}

export function useHashRoute() {
  const hash = useSyncExternalStore(subscribe, getHash)
  const [path, query] = hash.slice(2).split('?')
  const [key, target] = hash.startsWith('#/') ? path.split('/') : []
  const screen = screens.find((item) => item === key) ?? 'flow'
  let caseId: string | null = null
  if (target && (screen === 'today' || screen === 'report')) {
    try {
      caseId = decodeURIComponent(target)
    } catch {
      // 잘못 인코딩된 상세 링크는 해당 화면의 기본 목록을 연다.
    }
  }
  return { screen, caseId, day: new URLSearchParams(query).get('day') }
}
