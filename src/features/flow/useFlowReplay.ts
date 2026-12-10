import { useEffect, useMemo, useState } from 'react'
import { DAYS } from '../../data/sample'

const TICK_MS = 100
const DAY_END = 1440
const INITIAL_MINUTE = 9 * 60

type Alert = { id: string; minute: number; amount: number; score: number; aiOnly: boolean }
type Playback = { minute: number; alerts: Alert[] }

export function useFlowReplay() {
  const [dayKey, setDayKey] = useState(DAYS[0].key)
  const [playback, setPlayback] = useState<Playback>({ minute: INITIAL_MINUTE, alerts: [] })
  const [speed, setSpeed] = useState(10)
  const [playing, setPlaying] = useState(false)
  const day = DAYS.find((entry) => entry.key === dayKey) ?? DAYS[0]
  const { minute, alerts } = playback
  const closed = minute >= DAY_END
  const running = playing && !closed

  const events = useMemo(() => [
    ...day.cases.map((entry) => ({
      id: entry.id, minute: entry.candidate.minute, amount: entry.candidate.usd,
      score: entry.score, aiOnly: entry.rule_hits.length === 0,
    })),
    ...day.outOfListRules.map((entry) => ({
      id: entry.id, minute: entry.minute, amount: entry.txn.usd,
      score: entry.score, aiOnly: false,
    })),
  ], [day])

  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => {
      setPlayback((previous) => {
        const minute = Math.min(DAY_END, previous.minute + speed * TICK_MS / 1000)
        const arrived = events.filter((event) => event.minute > previous.minute && event.minute <= minute)
        const alerts = arrived.length
          ? [...previous.alerts, ...arrived].sort((a, b) => b.score - a.score || a.minute - b.minute)
          : previous.alerts
        return { minute, alerts }
      })
    }, TICK_MS)
    return () => window.clearInterval(timer)
  }, [events, running, speed])

  function restart(from: number) {
    setPlaying(false)
    setPlayback({ minute: from, alerts: [] })
  }

  function loadDay(key: string) {
    setDayKey(key)
    restart(INITIAL_MINUTE)
  }

  function acknowledgeAlert(id?: string) {
    setPlayback((previous) => ({
      ...previous,
      alerts: id ? previous.alerts.filter((alert) => alert.id !== id) : [],
    }))
  }

  return { day, minute, speed, closed, running, alerts, acknowledgeAlert, loadDay, restart, setSpeed, setPlaying }
}
