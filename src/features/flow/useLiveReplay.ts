import { useEffect, useMemo, useRef, useState } from 'react'
import type { SetStateAction } from 'react'
import { getDays, getReplayState, load, pause, play, setSpeed as postSpeed } from '../../api'
import type { ReplaySpeed, Row, Snapshot } from '../../api'
import { connect, useReplay } from '../../store/replay'
import type { Day } from '../../types'
import { refreshFeed, rowToCase, rowToOutOfList, useFeed } from '../live/dayFeed'
import { replayMinute } from './replayRows'
import type { useFlowReplay } from './useFlowReplay'

type Alert = ReturnType<typeof useFlowReplay>['alerts'][number]

/** 거래 흐름 화면이 쓰는 재생 조작. BE 재생이면 days · processed · note가 더 붙는다. */
export type FlowControls = ReturnType<typeof useFlowReplay> & {
  source?: 'api' | 'sample'
  days?: string[]
  processed?: number
  note?: string | null
}

function dayLabel(day: string): string {
  const [, month, date] = day.split('-')
  return `${Number(month)}월 ${Number(date)}일`
}

/** 스냅샷 한 장을 화면의 하루 모양으로 바꾼다. 재생 중 목록은 점수 상위 50건(잠정)이다. */
export function snapshotToDay(snapshot: Snapshot): Day {
  return {
    key: snapshot.day,
    label: dayLabel(snapshot.day),
    k: snapshot.k,
    cases: snapshot.queue_top.map((row) => rowToCase(row, snapshot.day, snapshot.model_run_id)),
    outOfListRules: snapshot.rule_outside_recent.map((row) => rowToOutOfList(row, snapshot.day)),
    outOfListTotal: snapshot.n_rule_outside,
  }
}

function toAlert(row: Row, day: string, aiOnly: boolean): Alert {
  return { id: row.tx_id, minute: replayMinute(row.timestamp, day), amount: row.amount_usd, score: row.score ?? 0, aiOnly }
}

/**
 * 새로 들어온 경보를 고른다. 처음 받은 스냅샷에 이미 있던 거래는 경보로 띄우지 않는다.
 * 날이 바뀌거나 시각이 뒤로 가면(다시 불러옴) 본 목록을 비우고, 그 뒤 들어오는 거래를 경보로 띄운다.
 */
export function arrivals(previous: Snapshot | null, next: Snapshot, seen: Set<string>): Alert[] {
  if (previous && (previous.day !== next.day || next.t < previous.t)) seen.clear()
  const fresh: Alert[] = []
  for (const [rows, fromQueue] of [[next.queue_top, true], [next.rule_outside_recent, false]] as const) {
    for (const row of rows) {
      if (seen.has(row.tx_id)) continue
      seen.add(row.tx_id)
      if (previous) fresh.push(toAlert(row, next.day, fromQueue && row.rule_hits.length === 0))
    }
  }
  return fresh
}

/** BE 재생(/replay · /ws/replay)을 거래 흐름 화면의 조작 모양으로 감싼다. BE가 없으면 available=false. */
export function useLiveReplay(): { available: boolean; controls: FlowControls | null } {
  const { state: snapshot, connected } = useReplay()
  const feed = useFeed()
  const [days, setDays] = useState<string[]>([])
  const [reachable, setReachable] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [alerts, setAlerts] = useState<Alert[]>([])
  const previous = useRef<Snapshot | null>(null)
  const seen = useRef(new Set<string>())

  useEffect(() => {
    const controller = new AbortController()
    getDays(controller.signal).then((list) => {
      setDays(list)
      setReachable(true)
    }, () => undefined)
    // 첫 화면은 WS를 기다리지 않고 지금 상태를 한 번 읽어 둔다
    getReplayState(controller.signal).then((state) => {
      if (!previous.current) previous.current = state
      state.queue_top.forEach((row) => seen.current.add(row.tx_id))
      state.rule_outside_recent.forEach((row) => seen.current.add(row.tx_id))
    }, () => undefined)
    const stop = connect()
    return () => {
      controller.abort()
      stop()
    }
  }, [])

  useEffect(() => {
    if (!snapshot) return
    const before = previous.current
    const fresh = arrivals(before, snapshot, seen.current)
    const restarted = !before || before.day !== snapshot.day || snapshot.t < before.t
    if (restarted) setAlerts(fresh)
    else if (fresh.length) setAlerts((list) => [...list, ...fresh].sort((a, b) => b.score - a.score || a.minute - b.minute))
    // 하루가 마감되면 오늘 검토 목록(확정 500건)을 BE에서 다시 읽는다
    if (snapshot.closed && !before?.closed) refreshFeed()
    previous.current = snapshot
  }, [snapshot])

  const confirmed = snapshot?.closed && feed.source === 'api' ? feed.days.find((d) => d.key === snapshot.day) : undefined
  const day = useMemo(() => (snapshot ? confirmed ?? snapshotToDay(snapshot) : null), [snapshot, confirmed])

  if (!snapshot || !day || !(reachable || connected)) return { available: false, controls: null }

  async function run(action: () => Promise<unknown>) {
    try {
      setNote(null)
      await action()
    } catch (error) {
      setNote(`BE 재생 조작에 실패했어요: ${error instanceof Error ? error.message : '알 수 없는 오류'}`)
    }
  }

  const minute = snapshot.closed ? 1440 : replayMinute(snapshot.t, snapshot.day)
  const hhmm = (value: number) => {
    const m = Math.max(0, Math.min(1439, Math.floor(value)))
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
  }

  return {
    available: true,
    controls: {
      source: 'api',
      days,
      processed: snapshot.processed,
      note: note ?? (connected ? null : 'BE 실시간 연결이 끊겨 다시 잇는 중이에요.'),
      day,
      minute,
      speed: snapshot.speed,
      closed: snapshot.closed,
      running: snapshot.playing && !snapshot.closed,
      alerts,
      acknowledgeAlert: (id?: string) => setAlerts((list) => (id ? list.filter((alert) => alert.id !== id) : [])),
      loadDay: (key: string) => void run(() => load(key)),
      restart: (from: number) => void run(() => load(snapshot.day, from > 0 ? hhmm(from) : undefined)),
      setSpeed: ((value: SetStateAction<number>) => {
        const next = typeof value === 'function' ? value(snapshot.speed) : value
        void run(() => postSpeed(next as ReplaySpeed))
      }) as FlowControls['setSpeed'],
      setPlaying: ((value: SetStateAction<boolean>) => {
        const next = typeof value === 'function' ? value(snapshot.playing) : value
        if (next !== snapshot.playing) void run(() => (next ? play() : pause()))
      }) as FlowControls['setPlaying'],
    },
  }
}
