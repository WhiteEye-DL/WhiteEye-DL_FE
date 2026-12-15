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

  it('배포 환경의 WebSocket 주소로 연결한다', () => {
    vi.stubEnv('VITE_WS_URL', ' wss://be.example.test/ws/replay ')
    try {
      stop = store.connect(factory)
      expect(factory).toHaveBeenLastCalledWith('wss://be.example.test/ws/replay')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('연결을 두 번 시작하면 기존 소켓과 이전 정리 함수가 새 연결에 영향을 주지 않는다', () => {
    const stopPrevious = stop
    sockets[0].open()
    stop = store.connect(factory)

    expect(sockets[0].close).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot().connected).toBe(false)
    stopPrevious()
    sockets[0].open()
    sockets[0].message(snapshot)
    expect(sockets[1].close).not.toHaveBeenCalled()
    expect(store.getSnapshot()).toEqual({ state: null, connected: false })

    sockets[1].open()
    sockets[1].message(snapshot)
    expect(store.getSnapshot()).toEqual({ state: snapshot, connected: true })
  })

  it('열리기 전에 중단하면 늦게 도착한 이벤트를 무시하고 다시 연결하지 않는다', () => {
    stop()
    sockets[0].open()
    sockets[0].message(snapshot)
    sockets[0].disconnect()
    vi.advanceTimersByTime(5000)

    expect(sockets[0].close).toHaveBeenCalledTimes(1)
    expect(factory).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot()).toEqual({ state: null, connected: false })
  })


  describe('실시간 연결이 끊긴 동안 REST로 재생 상태를 채운다', () => {
    const later = { ...snapshot, t: '2022-09-09T13:00:00', processed_until: '2022-09-09T13:00:00' }

    it('연결 전 · 끊긴 동안에는 몇 초마다 읽어 넣고, 연결되면 멈춘다', async () => {
      stop()
      const poll = vi.fn(async () => later)
      stop = store.connect(factory, { poll, everyMs: 3000 })
      await vi.advanceTimersByTimeAsync(0)
      expect(poll).toHaveBeenCalledTimes(1)                       // 바로 한 번
      expect(store.getSnapshot()).toEqual({ state: later, connected: false })
      await vi.advanceTimersByTimeAsync(3000)
      expect(poll).toHaveBeenCalledTimes(2)
      sockets.at(-1)!.open()
      sockets.at(-1)!.message(snapshot)
      await vi.advanceTimersByTimeAsync(9000)
      expect(poll).toHaveBeenCalledTimes(2)                       // 연결된 동안은 안 읽음
      expect(store.getSnapshot().state).toEqual(snapshot)
      sockets.at(-1)!.disconnect()
      await vi.advanceTimersByTimeAsync(3000)
      expect(poll).toHaveBeenCalledTimes(3)                       // 다시 끊기면 이어서 읽음
      expect(store.getSnapshot()).toEqual({ state: later, connected: false })
    })

    it('읽는 사이 연결되면 늦게 온 REST 응답으로 덮지 않고, 실패는 무시한다', async () => {
      stop()
      let resolve!: (s: Snapshot) => void
      const poll = vi.fn()
        .mockImplementationOnce(() => new Promise<Snapshot>((r) => { resolve = r }))
        .mockImplementation(async () => { throw new Error('502') })
      stop = store.connect(factory, { poll, everyMs: 3000 })
      sockets.at(-1)!.open()
      sockets.at(-1)!.message(snapshot)
      resolve(later)
      await vi.advanceTimersByTimeAsync(0)
      expect(store.getSnapshot().state).toEqual(snapshot)
      sockets.at(-1)!.disconnect()
      await vi.advanceTimersByTimeAsync(3000)
      expect(store.getSnapshot()).toEqual({ state: snapshot, connected: false })   // 실패하면 이전 그대로
    })

    it('멈추면 더 읽지 않는다', async () => {
      stop()
      const poll = vi.fn(async () => later)
      stop = store.connect(factory, { poll, everyMs: 3000 })
      await vi.advanceTimersByTimeAsync(0)
      stop()
      await vi.advanceTimersByTimeAsync(10000)
      expect(poll).toHaveBeenCalledTimes(1)
    })
  })
})
