import { useEffect, useMemo, useState } from 'react'
import { DAYS } from '../../data/sample'

const TICK_MS = 100
const DAY_END = 1440
const INITIAL_MINUTE = 9 * 60

type Alert = { id: string; minute: number; amount: number; score: number; aiOnly: boolean }
/** alerts는 아직 확인 안 한 경보, alertLog는 이번 재생에서 들어온 경보 전체(경보함) */
type Playback = { minute: number; alerts: Alert[]; alertLog: Alert[] }

export function useFlowReplay() {
  const [dayKey, setDayKey] = useState(DAYS[0].key)
  const [playback, setPlayback] = useState<Playback>({ minute: INITIAL_MINUTE, alerts: [], alertLog: [] })
  const [speed, setSpeed] = useState(10)
  const [playing, setPlaying] = useState(false)
  const day = DAYS.find((entry) => entry.key === dayKey) ?? DAYS[0]
  const { minute, alerts, alertLog } = playback
  const closed = minute >= DAY_END
  const running = playing && !closed

  // 경보는 검토 목록 안 거래만 센다(목록 밖 규칙 경보는 오늘 검토 보조 탭에서 본다)
  const events = useMemo(() => day.cases.map((entry) => ({
    id: entry.id, minute: entry.candidate.minute, amount: entry.candidate.usd,
    score: entry.score, aiOnly: entry.rule_hits.length === 0,
  })), [day])

  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => {
      setPlayback((previous) => {
        const minute = Math.min(DAY_END, previous.minute + speed * TICK_MS / 1000)
        const arrived = events.filter((event) => event.minute > previous.minute && event.minute <= minute)
        const alerts = arrived.length
          ? [...previous.alerts, ...arrived].sort((a, b) => b.score - a.score || a.minute - b.minute)
          : previous.alerts
        const alertLog = arrived.length ? [...previous.alertLog, ...arrived] : previous.alertLog
        return { minute, alerts, alertLog }
      })
    }, TICK_MS)
    return () => window.clearInterval(timer)
  }, [events, running, speed])

  function restart(from: number) {
    setPlaying(false)
    setPlayback({ minute: from, alerts: [], alertLog: [] })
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

  return { day, minute, speed, closed, running, alerts, alertLog, acknowledgeAlert, loadDay, restart, setSpeed, setPlaying }
}
