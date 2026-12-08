import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import BrushFlow from '../components/BrushFlow'
import { CRITERIA, DAYS, OPINIONS, hhmm, historyOf, money, queueOf, usd } from '../data/sample'
import { latest, record, seen, useReviewLog } from '../store/reviews'
import type { Criterion, Opinion, QueueItem, Review } from '../types'
import './ReviewDesk.css'

/** 今 오늘 검토 — 왼쪽 목록(S-01) + 오른쪽 상세 · 판단(S-02) */
type Props = { dayKey: string; focusCase: string | null }
type Filter = 'all' | 'ai' | 'rule' | 'todo'
type Sort = 'score' | 'time'

const ALL_CRITERIA: Criterion[] = [1, 2, 3, 4]

// 계좌번호 · 금액 · 규칙 번호로 찾기 (AI 후보는 돈 흐름에 나온 계좌까지 본다)
function accountsOf(x: QueueItem): string[] {
  if (x.kind === 'rule') return [x.data.txn.from, x.data.txn.to]
  return [x.data.candidate, ...x.data.evidence].flatMap((t) => [t.from, t.to])
}
function matches(x: QueueItem, q: string) {
  const digits = q.replace(/[,\s달러$]/g, '')
  if (accountsOf(x).some((a) => a.includes(q))) return true
  if (digits && /^\d+$/.test(digits) && String(Math.round(x.usd)).includes(digits)) return true
  return x.kind === 'rule' && x.rule.toLowerCase().includes(q.toLowerCase())
}

function buildList(
  all: QueueItem[],
  filter: Filter,
  sort: Sort,
  grouped: boolean,
  query: string,
  reviews: Record<string, Review>,
) {
  let xs = all
  if (filter === 'ai') xs = xs.filter((x) => x.kind === 'ai')
  if (filter === 'rule') xs = xs.filter((x) => x.kind === 'rule')
  if (filter === 'todo') xs = xs.filter((x) => x.kind === 'ai' && !reviews[x.id])
  const q = query.trim()
  if (q) xs = xs.filter((x) => matches(x, q))
  const byScore = (a: QueueItem, b: QueueItem) => {
    if (a.kind !== b.kind) return a.kind === 'ai' ? -1 : 1
    if (a.kind === 'ai' && b.kind === 'ai') return b.score - a.score
    return a.minute - b.minute
  }
  const sorted = [...xs].sort(sort === 'score' ? byScore : (a, b) => a.minute - b.minute)
  if (!grouped) return sorted
  const key = (x: QueueItem) => (x.kind === 'ai' ? x.cluster : '~')
  return sorted.sort((a, b) => key(a).localeCompare(key(b), 'en', { numeric: true }))
}

function historyLine(account: string) {
  const h = historyOf(account)
  const alerts = h.pastAlerts ? `지난 경보 ${h.pastAlerts}회 (제외 ${h.pastExcluded}회).` : '지난 경보 없음.'
  return [`${h.firstSeen}부터 보임.`, alerts, h.note ? `${h.note}.` : ''].filter(Boolean).join(' ')
}
function rowDesc(x: QueueItem) {
  if (x.kind === 'rule') return x.data.text
  return `${x.data.criteria.map((c) => CRITERIA[c]).join(', ')}. 관계망 ${x.cluster}`
}
const opinionOf = (o: Opinion) => OPINIONS.find((x) => x.value === o)!
const clockOf = (iso: string) => new Date(iso).toTimeString().slice(0, 5)
const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ') || undefined

export default function ReviewDesk(props: Props) {
  const [dayKey, setDayKey] = useState(props.dayKey)
  useEffect(() => setDayKey(props.dayKey), [props.dayKey])
  const day = DAYS.find((d) => d.key === dayKey) ?? DAYS[0]
  const all = useMemo(() => queueOf(day), [day])
  const aiTotal = day.cases.length
  const overflow = Math.max(0, day.ruleTotal - day.k)
  const load = day.ruleTotal + aiTotal

  // 거래별 마지막 의견 (기록 전체는 store/reviews.ts에 쌓인다)
  const log = useReviewLog()
  const reviews = useMemo<Record<string, Review>>(
    () => Object.fromEntries(Object.entries(log).map(([id, l]) => [id, l[l.length - 1]])),
    [log],
  )
  const done = day.cases.filter((c) => reviews[c.id]).length
  const left = aiTotal - done

  const [filter, setFilter] = useState<Filter>(aiTotal ? 'ai' : 'all')
  const [sort, setSort] = useState<Sort>('score')
  const [grouped, setGrouped] = useState(false)
  const [query, setQuery] = useState('')
  const searchBox = useRef<HTMLInputElement>(null)

  const list = useMemo(
    () => buildList(all, filter, sort, grouped, query, reviews),
    [all, filter, sort, grouped, query, reviews],
  )
  const listRef = useRef(list)
  listRef.current = list

  const filters: { key: Filter; label: string; n: number }[] = [
    { key: 'ai', label: 'AI가 다시 고른 거래', n: aiTotal },
    { key: 'rule', label: '규칙 경보', n: day.rules.length },
    { key: 'todo', label: '아직 안 본 AI 후보', n: day.cases.filter((c) => !reviews[c.id]).length },
    { key: 'all', label: '전체', n: all.length },
  ]

  // 찾을 때는 탭과 상관없이 전체에서 찾는다
  function changeQuery(q: string) {
    if (q.trim() && !query.trim()) setFilter('all')
    setQuery(q)
  }

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = all.find((x) => x.id === selectedId) ?? null

  // 날짜가 바뀌거나 거래 흐름 화면에서 고른 거래가 오면 처음 거래를 고른다
  useLayoutEffect(() => {
    const d = DAYS.find((x) => x.key === dayKey) ?? DAYS[0]
    const f: Filter = d.cases.length ? 'ai' : 'all'
    setFilter(f)
    setSelectedId(props.focusCase ?? buildList(queueOf(d), f, sort, grouped, query, reviews)[0]?.id ?? null)
    // 날짜 · 고른 거래가 바뀔 때만 다시 고른다
  }, [dayKey, props.focusCase])

  // 처음 여는 건만 붓 획을 그리고, 다시 보거나 빠르게 넘길 때는 바로 보여 준다
  const firstLook = !!selectedId && !seen.has(selectedId)
  const [opinion, setOpinion] = useState<Opinion | null>(null)
  const [reason, setReason] = useState('')
  const prevSel = useRef<string | null>(null)
  const listEl = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const old = prevSel.current
    if (old && old !== selectedId) seen.add(old)
    prevSel.current = selectedId
    const saved = selectedId ? latest(selectedId) : undefined
    setOpinion(saved?.opinion ?? null)
    setReason(saved?.reason ?? '')
    if (selectedId) listEl.current?.querySelector(`[data-id="${selectedId}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [selectedId])

  function move(step: number) {
    const xs = listRef.current
    const i = xs.findIndex((x) => x.id === selectedId)
    const next = xs[Math.min(xs.length - 1, Math.max(0, i + step))]
    if (next) setSelectedId(next.id)
  }

  const reasonBox = useRef<HTMLTextAreaElement>(null)
  const [justSaved, setJustSaved] = useState<string | null>(null)
  const last = selected ? reviews[selected.id] : undefined
  const changed = !last || last.opinion !== opinion || last.reason !== reason.trim()
  const canSave = selected?.kind === 'ai' && opinion !== null && reason.trim().length > 0 && changed

  function choose(o: Opinion) {
    if (selected?.kind !== 'ai') return
    setOpinion(o)
    window.setTimeout(() => reasonBox.current?.focus())
  }

  function save() {
    const s = selected
    if (!s || !canSave || !opinion) return
    const kind = record(s.id, opinion, reason.trim())
    setJustSaved(s.id)
    window.setTimeout(() => {
      setJustSaved(null)
      // 고친 의견이면 그 자리에 머문다. 처음 저장했을 때만 다음 건으로 넘어간다
      if (kind === 'edit') return
      const order = listRef.current.filter((x) => x.kind === 'ai')
      const at = order.findIndex((x) => x.id === s.id)
      const next = order.slice(at + 1).find((x) => !latest(x.id)) ?? order.find((x) => !latest(x.id))
      if (next) setSelectedId(next.id)
    }, 650)
  }

  // 키보드: 최신 상태를 읽도록 핸들러를 ref에 둔다
  const onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName
    const typing = tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT'
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      save()
      return
    }
    if (e.key === 'Escape' && typing) {
      if (e.target === searchBox.current) setQuery('')
      ;(e.target as HTMLElement).blur()
      return
    }
    if (typing) return
    if (e.key === '/') {
      e.preventDefault()
      searchBox.current?.focus()
      return
    }
    const o = OPINIONS.find((x) => x.key === e.key)
    if (o) {
      e.preventDefault()
      choose(o.value)
    } else if (e.key === 'j' || e.key === 'ArrowDown') {
      e.preventDefault()
      move(1)
    } else if (e.key === 'k' || e.key === 'ArrowUp') {
      e.preventDefault()
      move(-1)
    }
  }
  const keyRef = useRef(onKey)
  keyRef.current = onKey
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e)
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  const aiCase = selected?.kind === 'ai' ? selected.data : null
  const ruleAlert = selected?.kind === 'rule' ? selected.data : null
  const txn = aiCase?.candidate ?? ruleAlert?.txn ?? null
  const timeline = aiCase ? [aiCase.candidate, ...aiCase.evidence].sort((a, b) => a.minute - b.minute) : []
  const sameCluster = aiCase ? day.cases.filter((c) => c.cluster === aiCase.cluster).length : 0
  const history = selected ? (log[selected.id] ?? []) : []
  const rulePct = Math.min(100, (day.ruleTotal / day.k) * 100)

  return (
    <section className="desk">
      {/* 목록 */}
      <aside className="side" aria-label="오늘 검토할 거래">
        <header className="sum">
          <div className="date" role="tablist" aria-label="날짜">
            {DAYS.map((d) => (
              <button
                key={d.key}
                role="tab"
                className={cx('serif', d.key === dayKey && 'on')}
                aria-selected={d.key === dayKey}
                onClick={() => setDayKey(d.key)}
              >
                {d.label}
              </button>
            ))}
          </div>
          <p className="basis">24시 마감 기준 확정 목록입니다. 거래 흐름 화면의 숫자는 재생 시각까지 본 잠정치입니다.</p>
          {aiTotal > 0 && (
            <div className={cx('prog', !left && 'fin')}>
              <p className="pline">
                {left ? (
                  <>
                    AI 후보 <b className="serif">{aiTotal}</b>건 중 <b className="serif">{done}</b>건 검토, 남은{' '}
                    <b className="serif red">{left}</b>건
                  </>
                ) : (
                  `오늘 AI 후보 ${aiTotal}건을 모두 검토했습니다.`
                )}
              </p>
              <div className="pbar" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={aiTotal}>
                <span style={{ width: `${(done / aiTotal) * 100}%` }} />
              </div>
            </div>
          )}
          <p className="line">
            규칙 경보 <b>{day.ruleTotal}</b>건, AI가 다시 고른 거래 <b>{aiTotal}</b>건
          </p>
          <div className="gauge" title={`하루 처리량 ${day.k}건 중 ${load}건`}>
            <span className="rule" style={{ width: `${rulePct}%` }} />
            <span className="ai" style={{ width: `${Math.min(100 - rulePct, (aiTotal / day.k) * 100)}%` }} />
          </div>
          <p className="cap">
            하루 처리량 {day.k}건 중 {Math.min(load, day.k)}건
            {overflow > 0 && <span className="over">규칙 경보가 {overflow}건 넘침. 오늘은 AI 후보 없음</span>}
          </p>
        </header>

        <div className="tools">
          <div className="tabs" role="tablist">
            {filters.map((f) => (
              <button
                key={f.key}
                role="tab"
                aria-selected={filter === f.key}
                className={cx(filter === f.key && 'on')}
                onClick={() => setFilter(f.key)}
              >
                {f.label} <span>{f.n}</span>
              </button>
            ))}
          </div>
          <div className="find">
            <input
              ref={searchBox}
              value={query}
              onChange={(e) => changeQuery(e.target.value)}
              type="search"
              aria-label="계좌번호, 금액, 규칙 번호로 찾기"
              placeholder="계좌번호, 금액, 규칙 번호로 찾기"
            />
            {query ? (
              <button type="button" className="clear" onClick={() => setQuery('')}>
                지우기
              </button>
            ) : (
              <kbd>/</kbd>
            )}
          </div>
          {query.trim() && (
            <p className="found">
              「{query.trim()}」 {list.length}건
            </p>
          )}
          <div className="opts">
            <label>
              정렬
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                <option value="score">우선순위</option>
                <option value="time">시각</option>
              </select>
            </label>
            <label className="chk">
              <input type="checkbox" checked={grouped} onChange={(e) => setGrouped(e.target.checked)} /> 관계망끼리 모으기
            </label>
          </div>
        </div>

        <div ref={listEl} className="rows" role="listbox" aria-label="거래 목록">
          <div className="thead" aria-hidden="true">
            <span>구분</span>
            <span>시각</span>
            <span className="r">금액(달러)</span>
            <span className="r">우선순위 / 규칙</span>
            <span />
          </div>
          {list.map((x) => {
            const r = reviews[x.id]
            return (
              <button
                key={x.id}
                data-id={x.id}
                role="option"
                aria-selected={x.id === selectedId}
                className={cx('row', x.id === selectedId && 'on', !!r && 'done', x.kind === 'ai' && 'ai')}
                onClick={() => setSelectedId(x.id)}
              >
                <span className="src">{x.kind === 'ai' ? 'AI 후보' : '규칙'}</span>
                <span className="t">{hhmm(x.minute)}</span>
                <span className="amt">{money(x.usd)}</span>
                <span className="tag">{x.kind === 'ai' ? x.score.toFixed(2) : x.rule}</span>
                <span className="st">
                  {r && (
                    <i
                      className={`mini serif ${r.opinion}`}
                      title={opinionOf(r.opinion).label}
                      aria-label={opinionOf(r.opinion).label}
                    >
                      {opinionOf(r.opinion).mark}
                    </i>
                  )}
                </span>
                <span className="desc">{rowDesc(x)}</span>
              </button>
            )
          })}
          {!list.length && (
            <p className="none">
              이 조건에 맞는 거래가 없습니다.{' '}
              {query && (
                <button type="button" className="clear" onClick={() => setQuery('')}>
                  찾기 지우기
                </button>
              )}
            </p>
          )}
        </div>
        <p className="keys">J K 이동 &nbsp; 1 2 3 의견 &nbsp; Ctrl+Enter 저장 &nbsp; / 찾기</p>
      </aside>

      {/* 상세 */}
      <div className="detail">
        <p className="demo">과거 거래 재생 시연. 점수는 검토 우선순위이며 확정 판정이 아닙니다.</p>

        {selected && txn ? (
          <div key={selected.id} className="body">
            <header className="facts">
              <div className="money">
                <span className="n serif">{money(txn.usd)}</span>
                <span className="u">달러</span>
              </div>
              <div className="cell">
                <span className="k">시각</span>
                <span className="v serif">{hhmm(txn.minute)}</span>
              </div>
              <div className="cell">
                <span className="k">보낸 계좌 → 받은 계좌</span>
                <span className="v serif">
                  {txn.from} → {txn.to}
                </span>
              </div>
              <div className="cell">
                <span className="k">방식</span>
                <span className="v">{txn.format}</span>
              </div>
              {aiCase && (
                <div className="seal" title="검토 순서를 정하는 점수입니다. 확정 판정이 아닙니다.">
                  <span className="v serif">{aiCase.score.toFixed(2)}</span>
                  <span className="k">검토 우선순위</span>
                </div>
              )}
              {justSaved === selected.id && (
                <div className="stamp serif" aria-hidden="true">
                  審
                </div>
              )}
            </header>

            {aiCase && (
              <>
                <p className="why">
                  규칙은 통과했고 AI가 다시 고른 거래입니다. 관계망 <b>{aiCase.cluster}</b>에 오늘 {sameCluster}건이
                  있습니다. <span className="sum2">요약: {aiCase.headline}</span>
                </p>
                <ul className="crit" aria-label="심사 기준">
                  {ALL_CRITERIA.map((cr) => {
                    const hit = aiCase.criteria.includes(cr)
                    return (
                      <li key={cr} className={hit ? 'hit' : 'miss'}>
                        <span className="mark">{hit ? '해당' : '아님'}</span>
                        {CRITERIA[cr]}
                      </li>
                    )
                  })}
                </ul>

                <div className="evidence">
                  <BrushFlow candidate={aiCase.candidate} evidence={aiCase.evidence} instant={!firstLook} />
                  <table className="tl">
                    <caption>돈이 움직인 순서</caption>
                    <tbody>
                      {timeline.map((t) => (
                        <tr key={t.id} className={cx(t.id === aiCase.candidate.id && 'cand')}>
                          <td className="t serif">{hhmm(t.minute)}</td>
                          <td>
                            {t.from} → {t.to}
                          </td>
                          <td className="amt">{usd(t.usd)}</td>
                          <td className="fmt">{t.format}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {ruleAlert && (
              <p className="why">
                모의 규칙 <b>{ruleAlert.rule}</b>가 잡은 거래입니다({ruleAlert.text}). 규칙 경보는 기존 시스템에서
                처리하며, 여기서는 AI 후보와 비교하려고 보여 줍니다.
              </p>
            )}

            <section className="hist" aria-label="계좌의 지난 기록">
              <h2 className="serif">계좌의 지난 기록</h2>
              <dl>
                {[txn.from, txn.to].map((a) => (
                  <div key={a} className="pair">
                    <dt className="serif">{a}</dt>
                    <dd>
                      {historyLine(a)}{' '}
                      <button type="button" className="link" onClick={() => changeQuery(a)}>
                        오늘 목록에서 찾기
                      </button>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            {history.length > 0 && (
              <section className="log" aria-label="의견 기록">
                <h2 className="serif">의견 기록</h2>
                <ol>
                  {history.map((r, i) => (
                    <li key={r.savedAt + i} className={cx(i < history.length - 1 && 'old')}>
                      <span className="when serif">{clockOf(r.savedAt)}</span>
                      <span className="who">{r.by}</span>
                      <b>{opinionOf(r.opinion).label}</b>
                      <span className="rs">{r.reason}</span>
                      {i > 0 && <span className="ed">고침</span>}
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </div>
        ) : (
          <p className="pick serif">왼쪽 목록에서 거래를 고르세요.</p>
        )}

        {/* 판단: 화면 아래에 늘 고정 */}
        {aiCase ? (
          <form
            className="decide"
            onSubmit={(e) => {
              e.preventDefault()
              save()
            }}
          >
            <div className="ops" role="radiogroup" aria-label="담당자 의견">
              {OPINIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={opinion === o.value}
                  className={cx(opinion === o.value && 'on')}
                  onClick={() => choose(o.value)}
                >
                  <span className="key">{o.key}</span>
                  {o.label}
                </button>
              ))}
            </div>
            <textarea
              ref={reasonBox}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              aria-label="사유"
              placeholder="사유 (필수). 왜 이렇게 판단했는지 적어 주세요."
            />
            <button type="submit" className="save" disabled={!canSave}>
              {last ? '고친 의견 저장' : '의견 저장'}
            </button>
            <p className="warn" role="note">
              <span className="ju serif" aria-hidden="true">
                注
              </span>
              고객에게 연락하기 전에 누설 위험을 확인하세요. 의심거래를 검토하거나 보고한 사실은 고객에게 알리면 안
              됩니다.
            </p>
          </form>
        ) : (
          ruleAlert && <p className="decide note">규칙 경보는 기존 시스템에서 처리합니다.</p>
        )}
      </div>
    </section>
  )
}
