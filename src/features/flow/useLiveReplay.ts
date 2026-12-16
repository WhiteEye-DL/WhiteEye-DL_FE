import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SetStateAction } from 'react'
import { ApiError, getDays, getReplayState, load, pause, play, setSpeed as postSpeed } from '../../api'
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
  /** 공개 체험 서버에서 청중이 누른 재생 — 서버 재생 대신 이 브라우저에서만 시연 데이터로 돈다 */
  visitor?: boolean
  /** 체험 재생 중 「오늘 검토」가 열 서버 날짜와 발표 화면으로 돌아가기 */
  reviewDay?: string
  backToServer?: () => void
  days?: string[]
  processed?: number
  note?: string | null
}

function hhmm(value: number): string {
  const m = Math.max(0, Math.min(1439, Math.floor(value)))
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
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
  return { id: row.tx_id, minute: replayMinute(row.timestamp, day), amount: Math.round(row.amount_usd * 100) / 100, score: row.score ?? 0, aiOnly }
}

/**
 * 새로 들어온 경보를 고른다. 경보는 검토 목록(잠정 상위 목록)에 새로 든 거래만 센다.
 * 목록 밖 규칙 경보는 하루 수만 건이라 경보로 띄우지 않고 오늘 검토의 보조 탭에서 본다.
 * 처음 받은 스냅샷에 이미 있던 거래는 경보로 띄우지 않는다.
 * 날이 바뀌거나 시각이 뒤로 가면(다시 불러옴) 본 목록을 비우고, 그 뒤 들어오는 거래를 경보로 띄운다.
 */
export function arrivals(previous: Snapshot | null, next: Snapshot, seen: Set<string>): Alert[] {
  if (previous && (previous.day !== next.day || next.t < previous.t)) seen.clear()
  const fresh: Alert[] = []
  for (const row of next.queue_top) {
    if (seen.has(row.tx_id)) continue
    seen.add(row.tx_id)
    if (previous) fresh.push(toAlert(row, next.day, row.rule_hits.length === 0))
  }
  return fresh
}

/** BE 재생(/replay · /ws/replay)을 거래 흐름 화면의 조작 모양으로 감싼다. BE가 없으면 available=false. */
export function useLiveReplay(): { available: boolean; controls: FlowControls | null; refused: boolean; clearRefused: () => void } {
  const { state: snapshot, connected } = useReplay()
  const feed = useFeed()
  const [days, setDays] = useState<string[]>([])
  const [reachable, setReachable] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  // 공개 체험 서버가 재생 조작을 발표자만 받는다고 거절(403)했는지 — 화면이 체험 재생으로 바꾼다
  const [refused, setRefused] = useState(false)
  const clearRefused = useCallback(() => setRefused(false), [])
  const [alerts, setAlerts] = useState<Alert[]>([])
  // 경보함: 확인(acknowledge)해도 지우지 않는 이번 재생 경보 전체
  const [alertLog, setAlertLog] = useState<Alert[]>([])
  const previous = useRef<Snapshot | null>(null)
  const seen = useRef(new Set<string>())

  const latest = useRef<Snapshot | null>(null)
  latest.current = snapshot

  const readDays = useCallback((signal?: AbortSignal) => {
    getDays(signal).then((list) => {
      setDays(list)
      setReachable(true)
    }, () => undefined)
  }, [])

  // BE가 화면보다 늦게 켜져도 날 목록이 시연 날짜로 남지 않게, 실시간 연결이 이어질 때마다 다시 읽는다
  useEffect(() => {
    if (connected) readDays()
  }, [connected, readDays])

  useEffect(() => {
    const controller = new AbortController()
    readDays(controller.signal)
    // 첫 화면은 WS를 기다리지 않고 지금 상태를 한 번 읽어 둔다
    getReplayState(controller.signal).then((state) => {
      if (!previous.current) previous.current = state
      state.queue_top.forEach((row) => seen.current.add(row.tx_id))
    }, () => undefined)
    const stop = connect()
    return () => {
      controller.abort()
      stop()
    }
  }, [readDays])

  useEffect(() => {
    if (!snapshot) return
    const before = previous.current
    const fresh = arrivals(before, snapshot, seen.current)
    const restarted = !before || before.day !== snapshot.day || snapshot.t < before.t
    if (restarted) {
      setAlerts(fresh)
      setAlertLog(fresh)
    } else if (fresh.length) {
      setAlerts((list) => [...list, ...fresh].sort((a, b) => b.score - a.score || a.minute - b.minute))
      setAlertLog((list) => [...list, ...fresh])
    }
    // 마감되면 확정 500건을, 「처음부터」 등으로 마감이 풀리면 비워진 목록을 BE에서 다시 읽는다
    if (before ? snapshot.closed !== before.closed : snapshot.closed) refreshFeed()
    previous.current = snapshot
  }, [snapshot])

  // 조작 함수는 렌더마다 새로 만들지 않는다(화면 effect가 함수 바뀜에 반응해 요청을 되풀이하지 않게)
  const run = useCallback(async (action: () => Promise<unknown>) => {
    try {
      setNote(null)
      await action()
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        setRefused(true)
        return
      }
      setNote(`재생 조작에 실패했어요: ${error instanceof Error ? error.message : '알 수 없는 오류'}`)
    }
  }, [])
  const setPlaying = useCallback((value: SetStateAction<boolean>) => {
    const current = latest.current?.playing ?? false
    const next = typeof value === 'function' ? value(current) : value
    if (next !== current) void run(() => (next ? play() : pause()))
  }, [run]) as FlowControls['setPlaying']
  const setSpeedLive = useCallback((value: SetStateAction<number>) => {
    const current = latest.current?.speed ?? 1
    const next = typeof value === 'function' ? value(current) : value
    void run(() => postSpeed(next as ReplaySpeed))
  }, [run]) as FlowControls['setSpeed']
  const acknowledgeAlert = useCallback((id?: string) => setAlerts((list) => (id ? list.filter((alert) => alert.id !== id) : [])), [])
  const loadDay = useCallback((key: string) => void run(() => load(key)), [run])
  const restart = useCallback((from: number) => {
    const current = latest.current
    if (current) void run(() => load(current.day, from > 0 ? hhmm(from) : undefined))
  }, [run])

  const confirmed = snapshot?.closed && feed.source === 'api' ? feed.days.find((d) => d.key === snapshot.day) : undefined
  const day = useMemo(() => (snapshot ? confirmed ?? snapshotToDay(snapshot) : null), [snapshot, confirmed])

  if (!snapshot || !day || !(reachable || connected)) return { available: false, controls: null, refused, clearRefused }

  const minute = snapshot.closed ? 1440 : replayMinute(snapshot.t, snapshot.day)

  return {
    available: true,
    refused,
    clearRefused,
    controls: {
      source: 'api',
      days,
      processed: snapshot.processed,
      note: note ?? (connected ? null : '서버 실시간 연결이 끊겨 다시 잇는 중이에요.'),
      day,
      minute,
      speed: snapshot.speed,
      closed: snapshot.closed,
      running: snapshot.playing && !snapshot.closed,
      alerts,
      alertLog,
      acknowledgeAlert,
      loadDay,
      restart,
      setSpeed: setSpeedLive,
      setPlaying,
    },
  }
}
