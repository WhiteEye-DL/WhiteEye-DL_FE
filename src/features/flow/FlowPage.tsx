import { useEffect, useMemo, useState } from 'react'
import HourChart from '../../components/HourChart'
import { DAYS, SPEEDS, hhmm, processedUntil, usd } from '../../data/sample'
import { useReviewLog } from '../../store/reviews'
import { Glass } from '../../ui/Glass'
import { FlowOverview } from './FlowOverview'
import { toReplayRow, toReviewView } from './replayRows'
import styles from './FlowPage.module.css'

const TICK_MS = 100
const DAY_END = 1440
const INITIAL_MINUTE = 9 * 60

export function FlowPage({ onOpenReview }: {
  onOpenReview: (day: string, caseId: string | null) => void
}) {
  const [dayKey, setDayKey] = useState(DAYS[0].key)
  const day = DAYS.find((entry) => entry.key === dayKey) ?? DAYS[0]
  const [minute, setMinute] = useState(INITIAL_MINUTE)
  const [speed, setSpeed] = useState(10)
  const [playing, setPlaying] = useState(false)
  const [presenting, setPresenting] = useState(false)
  const closed = minute >= DAY_END
  const running = playing && !closed
  const reviews = useReviewLog()

  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => {
      setMinute((value) => Math.min(DAY_END, value + speed * TICK_MS / 1000))
    }, TICK_MS)
    return () => window.clearInterval(timer)
  }, [running, speed])

  function restart(from: number) {
    setPlaying(false)
    setMinute(from)
  }

  const caseEvents = useMemo(() => day.cases.map((entry) => ({
    id: entry.id,
    caseId: entry.case_id,
    minute: entry.candidate.minute,
    amount: entry.candidate.usd,
    text: entry.headline,
    score: entry.score,
    ruleIds: entry.rule_hits.map(({ rule_id }) => rule_id).join(', '),
  })), [day])

  const ruleEvents = useMemo(() => [
    ...day.outOfListRules.map((entry) => ({
      id: entry.id,
      minute: entry.minute,
      amount: entry.txn.usd,
      text: entry.rule_hits.map(({ reason_text }) => reason_text).join(' · '),
      ruleIds: entry.rule_hits.map(({ rule_id }) => rule_id).join(', '),
    })),
    ...caseEvents.filter((entry) => entry.ruleIds).map((entry) => ({
      id: 'hit-' + entry.id,
      minute: entry.minute,
      amount: entry.amount,
      text: entry.text,
      ruleIds: entry.ruleIds,
    })),
  ], [caseEvents, day])

  const recent = [
    ...caseEvents.map((entry) => ({
      ...entry,
      key: 'case-' + entry.id,
      label: closed ? '상위 K' : '잠정 상위',
      detail: entry.score.toFixed(2),
    })),
    ...ruleEvents.map((entry) => ({
      ...entry,
      key: 'rule-' + entry.id,
      label: '규칙',
      detail: entry.ruleIds,
      caseId: null,
    })),
  ].filter((entry) => entry.minute <= minute).sort((a, b) => b.minute - a.minute).slice(0, 60)

  const savedOpinions = useMemo(() => {
    const cases = new Map(day.cases.map((entry) => [entry.case_id, toReplayRow(entry, day.key)]))
    return Object.entries(reviews).reduce((count, [caseId, history]) => {
      const row = cases.get(caseId)
      return row ? count + history.filter((review) => toReviewView(review, row) !== null).length : count
    }, 0)
  }, [day, reviews])
  const seconds = Math.min(59, Math.floor((minute - Math.floor(minute)) * 60))
  const clock = hhmm(minute) + ':' + String(seconds).padStart(2, '0')
  const replay = {
    day: day.key,
    dayLabel: day.label,
    minute,
    speed,
    playing: running,
    processed: processedUntil(minute),
    cases: day.cases,
    outOfListRules: day.outOfListRules,
  }

  return (
    <>
      <header className={styles.topbar}>
        <div className={styles.heading}>
          <h1>거래 흐름</h1>
          <label className={styles.date}>
            <select aria-label="재생할 날" value={dayKey} onChange={(event) => {
              setDayKey(event.target.value)
              restart(INITIAL_MINUTE)
            }}>
              {DAYS.map((entry) => <option key={entry.key} value={entry.key}>{entry.key} 재생</option>)}
            </select>
          </label>
          <span className={styles.mode}>과거 거래 재생 시연</span>
        </div>
        <div className={styles.actions}>
          <time className={styles.clock} aria-label={'재생 시각 ' + clock}>{clock}</time>
          <span className={styles.status} data-playing={running}>{closed ? '재생 완료' : running ? '재생 중' : '일시정지'}</span>
          <button className={styles.play} disabled={closed} onClick={() => setPlaying((value) => !value)}>
            {running ? '일시정지' : '재생'}
          </button>
        </div>
      </header>
      <div className={styles.content} data-presenting={presenting}>
        <FlowOverview
          replay={replay}
          savedOpinions={savedOpinions}
          presenting={presenting}
          onOpenCase={(caseId) => onOpenReview(day.key, caseId)}
        />

        <div className={styles.toolbar}>
          <span className={styles.queueNote}>
            {closed ? '하루 마감 · 상위 K(' + day.k + ') 확정' : '상위 K(' + day.k + ') 잠정 목록 · 24시에 확정'}
          </span>
          <div className={styles.tools}>
            <div className={styles.speeds} role="radiogroup" aria-label="재생 속도">
              <span>1초에</span>
              {SPEEDS.map((entry) => (
                <button key={entry.value} type="button" role="radio" aria-checked={speed === entry.value} onClick={() => setSpeed(entry.value)}>
                  {entry.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => restart(0)}>처음부터</button>
            <button type="button" aria-pressed={presenting} onClick={() => setPresenting((value) => !value)}>
              {presenting ? '평소 화면으로' : '발표 모드'}
            </button>
            {closed && <button className={styles.play} onClick={() => onOpenReview(day.key, null)}>오늘 검토 시작</button>}
          </div>
        </div>

        {!presenting && (
          <div className={styles.details}>
            <HourChart ruleMinutes={ruleEvents.map((entry) => entry.minute)} aiMinutes={caseEvents.map((entry) => entry.minute)} now={minute} />
            <Glass title="들어온 경보" detail="최근 순서 · 최대 60건">
              {recent.length > 0 ? (
                <table className={styles.recent} aria-label="들어온 경보">
                  <thead>
                    <tr><th scope="col">구분</th><th scope="col">시각</th><th scope="col">금액</th><th scope="col">점수·규칙</th><th scope="col">거래 내역</th></tr>
                  </thead>
                  <tbody>
                    {recent.map((entry) => (
                      <tr key={entry.key}>
                        <td>{entry.label}</td>
                        <td>{hhmm(entry.minute)}</td>
                        <td>{usd(entry.amount)}</td>
                        <td>{entry.detail}</td>
                        <td className={styles.detailCell}>
                          {entry.caseId ? (
                            <button type="button" className={styles.caseLink} onClick={() => onOpenReview(day.key, entry.caseId)}>
                              {entry.text} ↗
                            </button>
                          ) : entry.text}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className={styles.empty}>아직 들어온 경보가 없습니다.</p>}
            </Glass>
          </div>
        )}
      </div>
    </>
  )
}
