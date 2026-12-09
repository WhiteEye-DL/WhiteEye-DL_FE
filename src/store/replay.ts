import { useSyncExternalStore } from 'react'
import type { Snapshot } from '../api'

type Socket = Pick<WebSocket, 'onopen' | 'onmessage' | 'onclose' | 'close'>
type SocketFactory = (url: string) => Socket
type Listener = () => void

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

  function connect(factory: SocketFactory = (url) => new WebSocket(url)) {
    stopConnection?.()
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const url = `${protocol}//${window.location.host}/ws/replay`
    let socket: Socket | undefined
    let retry: ReturnType<typeof setTimeout> | undefined
    let delay = 1000
    let stopped = false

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
        if (socket === next) update({ ...current, connected: true })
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
      }
    }

    function stop() {
      if (stopped) return
      stopped = true
      clearTimeout(retry)
      const previous = socket
      socket = undefined
      previous?.close()
      if (current.connected) update({ ...current, connected: false })
      if (stopConnection === stop) stopConnection = undefined
    }

    stopConnection = stop
    open()
    return stop
  }

  return { getSnapshot, subscribe, applySnapshot, connect }
}

const replay = createReplayStore()

export const { connect, applySnapshot } = replay

export function useReplay() {
  return useSyncExternalStore(replay.subscribe, replay.getSnapshot, replay.getSnapshot)
}
