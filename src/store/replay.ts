import { useSyncExternalStore } from 'react'
import { getReplayState, replaySocketUrl } from '../api'
import type { Snapshot } from '../api'

type Socket = Pick<WebSocket, 'onopen' | 'onmessage' | 'onclose' | 'close'>
type SocketFactory = (url: string) => Socket
type Listener = () => void

/** 실시간 연결이 없는 동안 REST로 재생 상태를 읽는 방법(BE가 다시 뜨는 동안 화면 시각이 멈춰 보이지 않게) */
interface Fallback {
  poll: () => Promise<Snapshot>
  everyMs: number
}

interface ReplayState {
  state: Snapshot | null
  connected: boolean
}

function isSnapshot(value: unknown): value is Snapshot {
  if (!value || typeof value !== 'object') return false
  const snapshot = value as Partial<Snapshot>
  return snapshot.type === 'snapshot' && typeof snapshot.day === 'string' &&
    typeof snapshot.t === 'string' && typeof snapshot.processed_until === 'string' &&
    Array.isArray(snapshot.queue_top) && Array.isArray(snapshot.rule_outside_recent)
}

export function createReplayStore() {
  let current: ReplayState = { state: null, connected: false }
  const listeners = new Set<Listener>()
  let stopConnection: (() => void) | undefined

  const getSnapshot = () => current

  function update(next: ReplayState) {
    current = next
    listeners.forEach((listener) => listener())
  }

  function subscribe(listener: Listener) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }

  function applySnapshot(state: Snapshot) {
    update({ ...current, state })
  }

  function connect(factory: SocketFactory = (url) => new WebSocket(url), fallback?: Fallback) {
    stopConnection?.()
    const url = replaySocketUrl()
    let socket: Socket | undefined
    let retry: ReturnType<typeof setTimeout> | undefined
    let pollTimer: ReturnType<typeof setTimeout> | undefined
    let delay = 1000
    let stopped = false

    // 연결 전 · 끊긴 동안에만 읽는다. 읽는 사이 연결되면 늦게 온 응답은 버린다(실시간 방송이 더 새것)
    function pollWhileDown() {
      if (!fallback || stopped || current.connected) return
      clearTimeout(pollTimer)
      fallback.poll().then((state) => {
        if (!stopped && !current.connected) applySnapshot(state)
      }, () => undefined).finally(() => {
        if (!stopped && !current.connected) pollTimer = setTimeout(pollWhileDown, fallback.everyMs)
      })
    }

    function scheduleRetry() {
      if (stopped) return
      retry = setTimeout(open, delay)
      delay = Math.min(delay * 2, 5000)
    }

    function open() {
      if (stopped) return
      let next: Socket
      try {
        next = factory(url)
      } catch {
        scheduleRetry()
        return
      }
      socket = next
      next.onopen = () => {
        if (socket !== next) return
        clearTimeout(pollTimer)
        update({ ...current, connected: true })
      }
      next.onmessage = (event) => {
        if (socket !== next || typeof event.data !== 'string') return
        let value: unknown
        try {
          value = JSON.parse(event.data)
        } catch {
          return
        }
        if (!isSnapshot(value)) return
        delay = 1000
        applySnapshot(value)
      }
      next.onclose = () => {
        if (socket !== next) return
        socket = undefined
        update({ ...current, connected: false })
        scheduleRetry()
        if (fallback) pollTimer = setTimeout(pollWhileDown, fallback.everyMs)
      }
    }

    function stop() {
      if (stopped) return
      stopped = true
      clearTimeout(retry)
      clearTimeout(pollTimer)
      const previous = socket
      socket = undefined
      previous?.close()
      if (current.connected) update({ ...current, connected: false })
      if (stopConnection === stop) stopConnection = undefined
    }

    stopConnection = stop
    open()
    pollWhileDown()
    return stop
  }

  return { getSnapshot, subscribe, applySnapshot, connect }
}

const replay = createReplayStore()

export const { applySnapshot } = replay

/** 화면용 연결: 실시간 방송이 끊긴 동안에는 3초마다 REST(`/replay/state`)로 재생 상태를 채운다 */
export const connect = () => replay.connect(undefined, { poll: () => getReplayState(), everyMs: 3000 })

export function useReplay() {
  return useSyncExternalStore(replay.subscribe, replay.getSnapshot, replay.getSnapshot)
}
