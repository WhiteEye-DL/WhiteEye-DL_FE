import { useEffect, useMemo, useRef, useState } from 'react'
import HourChart from '../components/HourChart'
import { DAYS, SPEEDS, hhmm, processedUntil, usd } from '../data/sample'
import type { AiCase } from '../types'
import './FlowScroll.css'

/** 流 거래 흐름 — 하루를 재생한다. 평소에는 시간대별 막대 + 들어온 경보, 발표 모드에서는 큰 시계 + 두루마리 */
type Props = { onOpenReview: (day: string, caseId: string | null) => void }

const TICK = 100
const HOURS = [0, 3, 6, 9, 12, 15, 18, 21, 24]
const pct = (min: number) => `${(min / 1440) * 100}%`

export default function FlowScroll({ onOpenReview }: Props) {
  const [dayKey, setDayKey] = useState(DAYS[0].key)
  const day = DAYS.find((d) => d.key === dayKey)!
  const [minute, setMinute] = useState(9 * 60)
  const [speed, setSpeed] = useState(10)
  const [playing, setPlaying] = useState(false)
  const [picked, setPicked] = useState<AiCase | null>(null)
  const [presenting, setPresenting] = useState(false)
  const closed = minute >= 1440

  // 재생 중에 속도를 바꿔도 타이머를 다시 만들지 않도록 ref로 읽는다
  const speedRef = useRef(speed)
  speedRef.current = speed

  useEffect(() => {
    if (!playing) return
    const id = window.setInterval(() => setMinute((m) => Math.min(1440, m + (speedRef.current * TICK) / 1000)), TICK)
    return () => window.clearInterval(id)
  }, [playing])

  useEffect(() => {
    if (closed && playing) setPlaying(false)
  }, [closed, playing])

  function restart(from = 0) {
    setPlaying(false)
    setPicked(null)
    setMinute(from)
  }

  function pickDay(key: string) {
    setDayKey(key)
    restart(9 * 60)
  }

  const seenRules = useMemo(() => day.rules.filter((r) => r.minute <= minute), [day, minute])
  const seenCases = useMemo(
    () => day.cases.filter((c) => c.candidate.minute <= minute).sort((a, b) => b.score - a.score),
    [day, minute],
  )
  // 시각이 가까운 도장은 위아래로 엇갈려 찍는다
  const sealRow = useMemo(() => {
    const rows: Record<string, number> = {}
    const sorted = [...day.cases].sort((a, b) => a.candidate.minute - b.candidate.minute)
    sorted.forEach((c, i) => {
      const prev = sorted[i - 1]
      rows[c.id] = prev && c.candidate.minute - prev.candidate.minute < 90 ? 1 - rows[prev.id] : 0
    })
    return rows
  }, [day])
  const ruleMinutes = useMemo(() => day.rules.map((r) => r.minute), [day])
  const aiMinutes = useMemo(() => day.cases.map((c) => c.candidate.minute), [day])

  const processed = processedUntil(minute)
  const overflow = Math.max(0, day.ruleTotal - day.k)
  const clock = hhmm(minute)

  // 평소 화면: 방금 들어온 순서대로 (AI는 마감 전까지 잠정)
  const recent = [
    ...seenRules.map((r) => ({ kind: 'rule' as const, id: r.id, minute: r.minute, label: r.rule, text: r.text, usd: r.txn.usd })),
    ...seenCases.map((c) => ({
      kind: 'ai' as const,
      id: c.id,
      minute: c.candidate.minute,
      label: c.score.toFixed(2),
      text: c.headline,
      usd: c.candidate.usd,
    })),
  ]
    .sort((a, b) => b.minute - a.minute)
    .slice(0, 60)

  return (
    <section className={`flow${presenting ? ' present' : ''}`}>
      <header className="top">
        <div className="when">
          <div className="days" role="tablist" aria-label="재생할 날">
            {DAYS.map((d) => (
              <button
                key={d.key}
                role="tab"
                aria-selected={d.key === dayKey}
                className={d.key === dayKey ? 'on' : undefined}
                onClick={() => pickDay(d.key)}
              >
                {d.label}
              </button>
            ))}
          </div>
          <p className="clock serif" aria-label={`재생 시각 ${clock}`}>
            {clock}
          </p>
        </div>

        <div className="controls">
          <button className="play" disabled={closed} onClick={() => setPlaying((p) => !p)}>
            {playing ? '멈춤' : '재생'}
          </button>
          <div className="speed" role="radiogroup" aria-label="재생 속도">
            <span>1초에</span>
            {SPEEDS.map((s) => (
              <button
                key={s.value}
                role="radio"
                aria-checked={speed === s.value}
                className={speed === s.value ? 'on' : undefined}
                onClick={() => setSpeed(s.value)}
              >
                {s.label}
              </button>
            ))}
          </div>
          <button className="ghost" onClick={() => restart(0)}>
            처음부터
          </button>
          <button className="ghost" aria-pressed={presenting} onClick={() => setPresenting((p) => !p)}>
            {presenting ? '평소 화면으로' : '발표 모드'}
          </button>
          <p className="demo">과거 거래 재생 시연. 실제 탐지 화면이 아닙니다.</p>
        </div>
      </header>

      <p className="story serif">
        지금까지 <b>{processed.toLocaleString()}건</b>이 지나갔습니다. 규칙이 <b>{seenRules.length}건</b>을 잡았고,{' '}
        {day.cases.length ? (
          <>
            규칙이 통과시킨 거래 가운데 AI가 <b className="red">{seenCases.length}건</b>을 다시 골랐습니다.
          </>
        ) : (
          'AI가 더 고를 여유는 없습니다.'
        )}
      </p>
      <p className="sub">
        {!closed
          ? '아직 잠정입니다. 24시에 하루를 마감하면 확정됩니다.'
          : overflow
            ? `마감했습니다. 규칙 경보가 하루 처리량 ${day.k}건을 ${overflow}건 넘었습니다.`
            : `마감했습니다. 확정된 AI 후보는 ${day.cases.length}건입니다.`}
      </p>

      {!presenting && <HourChart ruleMinutes={ruleMinutes} aiMinutes={aiMinutes} now={minute} />}

      {/* 두루마리 (발표 모드) */}
      {presenting && (
        <>
          <div className={`scroll${closed ? ' closed' : ''}`}>
            <div className="roller left" aria-hidden="true" />
            <div className="paper">
              <div className="unrolled" style={{ clipPath: `inset(0 ${100 - (minute / 1440) * 100}% 0 0)` }}>
                <div className="midline" />
                {HOURS.map((h) => (
                  <span key={h} className="hour" style={{ left: pct(h * 60) }}>
                    {h}시
                  </span>
                ))}

                {seenRules.map((r) => (
                  <button key={r.id} className="dot" style={{ left: pct(r.minute) }} title={`${hhmm(r.minute)} ${r.rule} ${r.text}`}>
                    <span className="tip">
                      {hhmm(r.minute)} {r.text}
                      <small>{r.rule}, 모의 규칙</small>
                    </span>
                  </button>
                ))}

                {seenCases.map((c) => (
                  <button
                    key={c.id}
                    className={`seal serif${picked?.id === c.id ? ' on' : ''}`}
                    style={{ left: pct(c.candidate.minute), top: sealRow[c.id] ? '30%' : '8%' }}
                    aria-label={`${c.name} ${hhmm(c.candidate.minute)}`}
                    title={`${c.name} ${hhmm(c.candidate.minute)} ${c.headline}`}
                    onClick={() => setPicked(c)}
                  >
                    {c.id}
                  </button>
                ))}
              </div>
              <div className="brush" style={{ left: pct(minute) }} aria-hidden="true" />
            </div>
            <div className="roller right" style={{ left: `calc(${pct(minute)} + 28px)` }} aria-hidden="true" />
            {closed && (
              <div className="end serif" aria-hidden="true">
                終
              </div>
            )}
          </div>
          <p className="legend">
            <span className="ldot" />
            규칙이 잡은 거래 <span className="lseal" />
            규칙은 통과했지만 AI가 다시 고른 거래
          </p>
        </>
      )}

      {picked && (
        <aside className="tag" key={picked.id}>
          <p className="t serif">
            {picked.name}, {hhmm(picked.candidate.minute)}
          </p>
          <p className="h serif">{picked.headline}</p>
          <p className="m">
            {picked.candidate.from} → {picked.candidate.to}, {usd(picked.candidate.usd)}. 검토 우선순위{' '}
            {picked.score.toFixed(2)}.{!closed && ` ${clock}까지의 거래만 보고 판단한 값입니다.`}
          </p>
          <div className="acts">
            <button className="open" onClick={() => onOpenReview(day.key, picked.id)}>
              이 거래 심사하기
            </button>
            <button className="ghost" onClick={() => setPicked(null)}>
              닫기
            </button>
          </div>
        </aside>
      )}

      {!presenting && recent.length > 0 && (
        <table className="recent">
          <caption>
            들어온 경보 <small>최근 순서, 최대 60건</small>
          </caption>
          <tbody>
            {recent.map((x) => (
              <tr key={x.id} className={x.kind}>
                <td className="src">{x.kind === 'ai' ? (closed ? 'AI' : 'AI 잠정') : '규칙'}</td>
                <td className="t serif">{hhmm(x.minute)}</td>
                <td className="amt">{usd(x.usd)}</td>
                <td className="lb">{x.label}</td>
                <td className="tx">{x.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {closed && (
        <div className="close-row">
          <button className="open big" onClick={() => onOpenReview(day.key, null)}>
            오늘 검토 시작
          </button>
        </div>
      )}
    </section>
  )
}
