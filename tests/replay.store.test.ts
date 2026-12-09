import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '../src/api'
import { createReplayStore } from '../src/store/replay'

const snapshot: Snapshot = {
  type: 'snapshot', day: '2022-09-09', t: '2022-09-09T12:00:00',
  processed_until: '2022-09-09T12:00:00', lag_seconds: 0, playing: true, speed: 10,
  closed: false, k: 20, model_run_id: 'fake-v1', processed: 19,
  queue_status: 'provisional', n_rule_hits: 0, n_rule_in_queue: 0, n_rule_outside: 0,
  queue_top: [{
    tx_id: 'seen', timestamp: '2022-09-09T11:00:00', sender: 'A', receiver: 'B',
    amount_usd: 10, payment_format: 'ACH', score: 1, rank: 1,
    rule_hits: [], criteria: [], cluster_id: null, review: null,
  }],
  rule_outside_recent: [], n_clusters: null, dropped: [],
}

class FakeSocket {
  onopen: WebSocket['onopen'] = null
  onclose: WebSocket['onclose'] = null
  onmessage: WebSocket['onmessage'] = null
  close = vi.fn()

  open() {
    this.onopen?.call(this as unknown as WebSocket, new Event('open'))
  }

  message(json: unknown) {
    this.onmessage?.call(this as unknown as WebSocket, new MessageEvent('message', { data: JSON.stringify(json) }))
  }

  disconnect() {
    this.onclose?.call(this as unknown as WebSocket, new CloseEvent('close'))
  }
}

describe('replay store', () => {
  let store: ReturnType<typeof createReplayStore>
  let sockets: FakeSocket[]
  let factory: ReturnType<typeof vi.fn<(url: string) => FakeSocket>>
  let stop: () => void

  beforeEach(() => {
    vi.useFakeTimers()
    store = createReplayStore()
    sockets = []
    factory = vi.fn(() => {
      const socket = new FakeSocket()
      sockets.push(socket)
      return socket
    })
    stop = store.connect(factory)
  })

  afterEach(() => {
    stop()
    vi.useRealTimers()
  })

  it('applies the first snapshot on connect', () => {
    expect(factory).toHaveBeenCalledWith(expect.stringContaining('/ws/replay'))
    sockets[0].open()
    sockets[0].message(snapshot)
    expect(store.getSnapshot()).toEqual({ state: snapshot, connected: true })
  })

  it('replaces the whole state on reconnect and ignores the old connection', () => {
    sockets[0].open()
    sockets[0].message(snapshot)
    sockets[0].disconnect()
    expect(store.getSnapshot().connected).toBe(false)
    vi.advanceTimersByTime(1000)
    const next = { ...snapshot, t: '2022-09-09T12:10:00', queue_top: [] }
    sockets[1].open()
    sockets[1].message(next)
    sockets[0].message(snapshot)
    expect(store.getSnapshot()).toEqual({ state: next, connected: true })
  })

  it('backs off to five seconds and cancels retries on cleanup', () => {
    for (const [index, delay] of [1000, 2000, 4000, 5000].entries()) {
      sockets[index].disconnect()
      vi.advanceTimersByTime(delay - 1)
      expect(factory).toHaveBeenCalledTimes(index + 1)
      vi.advanceTimersByTime(1)
      expect(factory).toHaveBeenCalledTimes(index + 2)
    }
    sockets[4].disconnect()
    stop()
    vi.advanceTimersByTime(5000)
    expect(factory).toHaveBeenCalledTimes(5)
  })
})
