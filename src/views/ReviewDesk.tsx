import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import BrushFlow from '../components/BrushFlow'
import { CRITERIA, OPINIONS, hhmm, historyOf, money, usd } from '../data/sample'
import { NO_CLUSTER, useCaseFacts, useEvidence, useFeed, viewLabel } from '../features/live/dayFeed'
import { REPORT_TOP_N, outsideReportScope } from '../features/report/reportScope'
import { ModelCard } from '../features/live/ModelCard'
import { latest, seen, useReviewLog } from '../store/reviews'
import { saveOpinion, useServerHistory, useServerReviews } from '../features/live/reviewSync'
import { DecisionStamp } from '../ui/DecisionStamp'
import { SCORE_HELP, criterionMark, formatLabel, unknownReason } from '../ui/plainText'
import { screenHref } from '../app/useHashRoute'
import type { Criterion, Opinion, OutOfListRuleAlert, Review, UnifiedCase } from '../types'
import './ReviewDesk.css'

/** 今 오늘 검토 — (가) 모델 위험 점수 상위 K(500) 통합 목록 + 상세 · 판단 */
type Props = {
  dayKey: string
  focusCase: string | null
  onOpenReportReview: (caseId: string) => void
}

type Tab = 'unified' | 'todo' | 'rule_hit' | 'out_of_list'
type Sort = 'score' | 'time'

const ALL_CRITERIA: Criterion[] = [1, 2, 3, 4, 5]

function matchesUnified(c: UnifiedCase, q: string): boolean {
  const digits = q.replace(/[,\s달러$]/g, '')
  const accounts = [c.candidate, ...c.evidence].flatMap((t) => [t.from, t.to])
  if (accounts.some((a) => a.toLowerCase().includes(q.toLowerCase()))) return true
  if (c.tx_id.includes(q) || c.case_id.toLowerCase().includes(q.toLowerCase())) return true
  if (digits && /^\d+$/.test(digits) && String(Math.round(c.candidate.usd)).includes(digits)) return true
  return c.rule_hits.some((h) => h.rule_id.toLowerCase().includes(q.toLowerCase()))
}

function matchesOutOfList(r: OutOfListRuleAlert, q: string): boolean {
  const digits = q.replace(/[,\s달러$]/g, '')
  if ([r.txn.from, r.txn.to].some((a) => a.toLowerCase().includes(q.toLowerCase()))) return true
  if (r.tx_id.includes(q)) return true
  if (digits && /^\d+$/.test(digits) && String(Math.round(r.txn.usd)).includes(digits)) return true
  return r.rule_hits.some((h) => h.rule_id.toLowerCase().includes(q.toLowerCase()))
}

function buildUnifiedList(
  cases: UnifiedCase[],
  tab: Exclude<Tab, 'out_of_list'>,
  sort: Sort,
  grouped: boolean,
  query: string,
  reviews: Record<string, Review>,
  criterion: Criterion | null = null,
): UnifiedCase[] {
  let xs = cases
  if (tab === 'todo') xs = xs.filter((c) => !reviews[c.case_id])
  if (tab === 'rule_hit') xs = xs.filter((c) => c.rule_hits.length > 0)
  if (criterion !== null) xs = xs.filter((c) => c.criteria.includes(criterion))
  const q = query.trim()
  if (q) xs = xs.filter((c) => matchesUnified(c, q))

  // D-B5: score 내림차순, 동점 tx_id 오름차순
  const byScore = (a: UnifiedCase, b: UnifiedCase) =>
    b.score - a.score || a.tx_id.localeCompare(b.tx_id, 'en', { numeric: true })
  const byTime = (a: UnifiedCase, b: UnifiedCase) =>
    a.candidate.minute - b.candidate.minute || b.score - a.score

  const sorted = [...xs].sort(sort === 'score' ? byScore : byTime)
  if (!grouped) return sorted
  return [...sorted].sort((a, b) => a.cluster.localeCompare(b.cluster, 'en', { numeric: true }))
}

function historyLine(account: string) {
  const h = historyOf(account)
  const alerts = h.pastAlerts ? `지난 경보 ${h.pastAlerts}회 (제외 ${h.pastExcluded}회).` : '지난 경보 없음.'
  return [`${h.firstSeen}부터 보임.`, alerts, h.note ? `${h.note}.` : ''].filter(Boolean).join(' ')
}

/** 서버 거래는 지난 경보 이력을 받지 않으므로, 이 화면이 실제로 아는 것(그날 확정 목록 안의 건수)만 말한다. */
function queueLine(account: string, cases: UnifiedCase[]) {
  const sent = cases.filter((c) => c.candidate.from === account).length
  const received = cases.filter((c) => c.candidate.to === account).length
  return `이날 확정 목록에 보낸 거래 ${sent}건 · 받은 거래 ${received}건.`
}

const opinionOf = (o: Opinion) => OPINIONS.find((x) => x.value === o)!
const clockOf = (iso: string) => new Date(iso).toTimeString().slice(0, 5)
const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ') || undefined

export default function ReviewDesk({ dayKey: initialDayKey, focusCase, onOpenReportReview }: Props) {
  const [dayKey, setDayKey] = useState(initialDayKey)
  useEffect(() => setDayKey(initialDayKey), [initialDayKey])
  const feed = useFeed()
  const days = feed.days
  const day = days.find((d) => d.key === dayKey) ?? days[0]
  // 시야는 서빙 데이터 전체에 하나라, 목록 첫 거래의 CaseFacts에서 읽는다
  const { facts: firstFacts } = useCaseFacts(feed.source === 'api' ? day.cases[0]?.tx_id ?? null : null)
  const view = viewLabel(firstFacts?.view_bank)
  useEffect(() => {
    if (feed.status !== 'loading' && !days.some((d) => d.key === dayKey)) setDayKey(days[0].key)
  }, [days, dayKey, feed.status])

  const totalTopK = day.cases.length
  const ruleHitInTopK = useMemo(() => day.cases.filter((c) => c.rule_hits.length > 0).length, [day])

  // 거래별 마지막 의견 (key = case_id 또는 out:${dayKey}:${id})
  const log = useReviewLog()
  const reviews = useMemo<Record<string, Review>>(
    () => Object.fromEntries(Object.entries(log).map(([id, l]) => [id, l[l.length - 1]])),
    [log],
  )
  const done = day.cases.filter((c) => reviews[c.case_id]).length
  const left = totalTopK - done

  const outRuleKey = (r: OutOfListRuleAlert) => `out:${day.key}:${r.id}`
  const outRuleReviewedCount = useMemo(
    () => day.outOfListRules.filter((r) => reviews[outRuleKey(r)]).length,
    [day.outOfListRules, day.key, reviews],
  )

  const [tab, setTab] = useState<Tab>('unified')
  const [sort, setSort] = useState<Sort>('score')
  const [grouped, setGrouped] = useState(false)
  const [query, setQuery] = useState('')
  const [criterion, setCriterion] = useState<Criterion | null>(null)
  const searchBox = useRef<HTMLInputElement>(null)

  const unifiedList = useMemo(
    () => (tab === 'out_of_list' ? [] : buildUnifiedList(day.cases, tab, sort, grouped, query, reviews, criterion)),
    [day.cases, tab, sort, grouped, query, reviews, criterion],
  )

  const outOfList = useMemo(() => {
    const q = query.trim()
    const base = q ? day.outOfListRules.filter((r) => matchesOutOfList(r, q)) : day.outOfListRules
    return [...base].sort((a, b) =>
      sort === 'score' ? b.score - a.score || a.rank_in_day - b.rank_in_day : a.minute - b.minute,
    )
  }, [day.outOfListRules, query, sort])

  const activeIds = useMemo(
    () => (tab === 'out_of_list' ? outOfList.map((r) => r.id) : unifiedList.map((c) => c.id)),
    [tab, unifiedList, outOfList],
  )
  const activeIdsRef = useRef(activeIds)
  activeIdsRef.current = activeIds

  const mainTabs: { key: Exclude<Tab, 'out_of_list'>; label: string; n: number }[] = [
    { key: 'unified', label: '통합 목록', n: totalTopK },
    { key: 'todo', label: '미검토', n: left },
    { key: 'rule_hit', label: '규칙 적중 포함', n: ruleHitInTopK },
  ]

  function changeQuery(q: string) {
    if (q.trim() && !query.trim() && tab !== 'out_of_list') setTab('unified')
    setQuery(q)
  }

  function changeCriterion(value: string) {
    const next = value === '' ? null : Number(value) as Criterion
    setCriterion(next)
    if (tab === 'out_of_list') return
    const matches = buildUnifiedList(day.cases, tab, sort, grouped, query, reviews, next)
    if (!matches.some((entry) => entry.id === selectedId)) setSelectedId(matches[0]?.id ?? null)
  }

  const [selectedId, setSelectedId] = useState<string | null>(null)
  // 다른 화면에서 열어 달라고 한 거래가 이 목록에 없으면 첫 거래를 대신 고르지 않는다(엉뚱한 거래에 의견을 쓰지 않게)
  const [missingFocus, setMissingFocus] = useState<string | null>(null)
  // 보던 거래가 목록에서 빠졌을 때(다음 날 마감 등) 남기는 안내와, 저장하지 못한 사유
  const [dropped, setDropped] = useState<{ id: string; draft: string } | null>(null)
  const selectedCase = useMemo(
    () => (tab !== 'out_of_list' ? day.cases.find((c) => c.id === selectedId) ?? null : null),
    [day.cases, selectedId, tab],
  )
  const selectedOutRule = useMemo(
    () => (tab === 'out_of_list' ? day.outOfListRules.find((r) => r.id === selectedId) ?? null : null),
    [day.outOfListRules, selectedId, tab],
  )

  const openedFor = useRef<string | null>(null)
  const listReady = useRef(false)
  useLayoutEffect(() => {
    const d = days.find((x) => x.key === dayKey) ?? days[0]
    // 목록만 새로 읽은 것이면(목록 밖 경보가 늦게 도착 등) 고른 거래와 쓰던 사유를 그대로 둔다
    const opening = `${dayKey}|${focusCase ?? ''}`
    const refreshed = openedFor.current === opening
    openedFor.current = opening
    const wasReady = listReady.current
    listReady.current = feed.status !== 'loading'
    const stillListed = (tab === 'out_of_list' ? d.outOfListRules : d.cases).some((entry) => entry.id === selectedId)
    if (refreshed && stillListed) {
      setMissingFocus(null)
      return
    }
    // 목록 밖 경보가 오기 전에 그 탭을 눌렀으면, 도착했을 때 그 탭에 남아 첫 경보를 고른다.
    // 다른 화면에서 열어 달라고 한 거래가 그 경보 안에 있으면 그 거래를 고른다
    if (refreshed && tab === 'out_of_list' && !selectedId && !dropped) {
      setMissingFocus(null)
      setSelectedId((d.outOfListRules.find((r) => r.id === focusCase) ?? d.outOfListRules[0])?.id ?? null)
      return
    }
    // 보던 거래가 사라졌으면 1위 거래를 대신 고르지 않는다(쓰던 의견이 다른 거래에 저장되지 않게)
    if (refreshed && wasReady && (selectedId || dropped)) {
      if (selectedId) {
        const saved = prevKey.current ? latest(prevKey.current)?.reason : undefined
        setDropped({ id: selectedId, draft: reason.trim() === (saved ?? '') ? '' : reason.trim() })
        setSelectedId(null)
        setTab('unified')
      }
      setCriterion(null)
      setMissingFocus(null)
      // 날짜까지 사라졌으면 곧 첫 날로 옮긴다. 그때도 새로 연 것으로 보지 않는다
      openedFor.current = `${d.key}|${focusCase ?? ''}`
      return
    }
    setDropped(null)
    setCriterion(null)
    setMissingFocus(null)
    if (focusCase) {
      const rule = d.outOfListRules.find((entry) => entry.id === focusCase)
      if (rule) {
        setQuery('')
        setTab('out_of_list')
        setSelectedId(rule.id)
        return
      }
      const matched = d.cases.find((entry) => entry.id === focusCase)
        ?? d.cases.find((entry) => entry.case_id === focusCase)
      if (matched) {
        setQuery('')
        setTab('unified')
        setSelectedId(matched.id)
        return
      }
      setTab('unified')
      setSelectedId(null)
      setMissingFocus(focusCase)
      return
    }
    setTab('unified')
    const first = buildUnifiedList(d.cases, 'unified', sort, grouped, '', reviews)[0]
    setSelectedId(first?.id ?? null)
  }, [dayKey, focusCase, days])

  function switchTab(nextTab: Tab) {
    setTab(nextTab)
    if (nextTab === 'out_of_list') {
      setSelectedId(day.outOfListRules[0]?.id ?? null)
    } else {
      const nextList = buildUnifiedList(day.cases, nextTab, sort, grouped, query, reviews, criterion)
      if (!nextList.some((c) => c.id === selectedId)) {
        setSelectedId(nextList[0]?.id ?? null)
      }
    }
  }

  const activeReviewKey = selectedCase
    ? selectedCase.case_id
    : selectedOutRule
      ? outRuleKey(selectedOutRule)
      : null
  const activeItemId = selectedCase?.id ?? selectedOutRule?.id ?? null

  const firstLook = !!selectedCase && !seen.has(selectedCase.id)
  const [opinion, setOpinion] = useState<Opinion | null>(null)
  const [reason, setReason] = useState('')
  const prevSel = useRef<string | null>(null)
  const prevKey = useRef<string | null>(null)
  const listEl = useRef<HTMLDivElement>(null)
  // BE에 저장된 의견은 화면이 뜬 뒤에 도착하므로, 도착하면 입력 칸도 그 의견으로 다시 채운다
  const storedForActive = activeReviewKey ? reviews[activeReviewKey] : undefined
  const storedAt = storedForActive?.savedAt

  useLayoutEffect(() => {
    const old = prevSel.current
    if (old && old !== selectedCase?.id) seen.add(old)
    prevSel.current = selectedCase?.id ?? null
    prevKey.current = activeReviewKey
    if (activeReviewKey) setDropped(null)
    const saved = activeReviewKey ? latest(activeReviewKey) : undefined
    setOpinion(saved?.opinion ?? null)
    setReason(saved?.reason ?? '')
    if (selectedId) listEl.current?.querySelector(`[data-id="${selectedId}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [selectedId, activeReviewKey, storedAt])

  function move(step: number) {
    const ids = activeIdsRef.current
    const i = ids.findIndex((id) => id === selectedId)
    const next = ids[Math.min(ids.length - 1, Math.max(0, i + step))]
    if (next) setSelectedId(next)
  }

  const reasonBox = useRef<HTMLTextAreaElement>(null)
  const [justSaved, setJustSaved] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedVersion, setSavedVersion] = useState(0)
  const loadError = useServerReviews(day, feed.source)
  // 다른 거래로 옮기면 앞 거래의 저장 실패 문구를 지운다
  useEffect(() => setSaveError(null), [activeReviewKey])
  const activeTxId = selectedCase?.tx_id ?? selectedOutRule?.tx_id ?? null
  const last = activeReviewKey ? reviews[activeReviewKey] : undefined
  const changed = !last || last.opinion !== opinion || last.reason !== reason.trim()
  const canSave = !!activeReviewKey && opinion !== null && reason.trim().length > 0 && changed && !saving

  function choose(o: Opinion) {
    if (!activeReviewKey) return
    setOpinion(o)
    window.setTimeout(() => reasonBox.current?.focus())
  }

  async function save() {
    if (!activeReviewKey || !activeItemId || !activeTxId || !canSave || !opinion) return
    const itemId = activeItemId
    setSaving(true)
    setSaveError(null)
    let kind: 'new' | 'edit'
    try {
      kind = await saveOpinion({ key: activeReviewKey, txId: activeTxId, opinion, reason: reason.trim(), source: feed.source })
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : '의견을 저장하지 못했어요.')
      return
    } finally {
      setSaving(false)
    }
    setSavedVersion((v) => v + 1)
    setJustSaved(itemId)
    window.setTimeout(() => {
      setJustSaved(null)
      if (kind === 'edit') return
      if (tab === 'out_of_list') {
        const at = outOfList.findIndex((x) => x.id === itemId)
        const next =
          outOfList.slice(at + 1).find((x) => !latest(outRuleKey(x))) ??
          outOfList.find((x) => !latest(outRuleKey(x)))
        if (next) setSelectedId(next.id)
      } else {
        const order = unifiedList
        const at = order.findIndex((x) => x.id === itemId)
        const next = order.slice(at + 1).find((x) => !latest(x.case_id)) ?? order.find((x) => !latest(x.case_id))
        if (next) setSelectedId(next.id)
      }
    }, 1100) // 각인이 내려앉는 걸 본 뒤 다음 거래로 넘어간다
  }

  const onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName
    const typing = tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT'
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      void save()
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

  const evidence = useEvidence(selectedCase, feed.source)
  const txn = selectedCase?.candidate ?? selectedOutRule?.txn ?? null
  const { facts: caseFacts, error: factsError } = useCaseFacts(feed.source === 'api' ? selectedCase?.tx_id ?? null : null)
  const timeline = selectedCase
    ? [selectedCase.candidate, ...evidence].sort((a, b) => a.minute - b.minute)
    : []
  const sameCluster = selectedCase ? day.cases.filter((c) => c.cluster === selectedCase.cluster).length : 0
  const serverHistory = useServerHistory(activeReviewKey, activeTxId, feed.source, savedVersion)
  const history = serverHistory ?? (activeReviewKey ? (log[activeReviewKey] ?? []) : [])

  const historyTitle = feed.source === 'api' ? '이날 목록에서 이 계좌' : '계좌의 지난 기록'

  return (
    <section className="desk">
      {/* 목록 */}
      <aside className="side" aria-label="오늘 검토할 거래">
        <header className="sum">
          <div className="date" role="tablist" aria-label="날짜">
            {days.map((d) => (
              <button
                key={d.key}
                role="tab"
                className={cx('serif', d.key === dayKey && 'on')}
                aria-selected={d.key === dayKey}
                onClick={() => {
                  // 다른 화면에서 거래를 열고 들어온 주소(#/today/거래?day=)를 그대로 두면
                  // 바꾼 날짜에서 그 거래를 찾다가 「목록에 없어요」가 뜨므로 주소도 그날 목록으로 바꾼다
                  setDayKey(d.key)
                  window.location.hash = screenHref('today', null, d.key)
                }}
              >
                {d.label}{feed.source === 'sample' && feed.status !== 'loading' ? ' (예시)' : ''}
              </button>
            ))}
          </div>
          <p className="basis" title={SCORE_HELP}>
            위험 점수가 높은 순서로 {day.k}건 · 규칙에 걸린 거래는 R- 배지로 표시
          </p>
          <p className="feed" data-source={feed.source} role="status">
            {feed.status === 'loading'
              ? '서버에서 확정 목록을 읽는 중이에요'
              : feed.source === 'api'
                ? `서버 확정 목록${view ? ` · ${view}` : ''}`
                : (
                  // 문장마다 줄을 바꿔 읽기 쉽게: 첫 줄은 굵게(무엇인지), 다음 줄들은 이유 · 할 일
                  <>
                    <strong>지금 보는 목록은 예시예요.</strong> 실제 재생한 거래가 아니라 화면 설명용이에요.
                    {(feed.note ?? '서버에 연결하지 않았어요.').split(/(?<=\.)\s+/).map((line) => <span key={line} className="feed-line">{line}</span>)}
                  </>
                )}
          </p>
          {feed.source === 'api' && feed.status !== 'loading' && day.cases[0] && <ModelCard modelRunId={day.cases[0].model_run_id} />}
          {dropped && (
            <p className="feed" data-source="missing" role="alert">
              보던 거래({dropped.id})가 목록에서 빠져 선택을 비웠어요. 볼 거래를 다시 골라 주세요.
              {dropped.draft && <> 저장하지 않은 사유: 「{dropped.draft}」</>}
            </p>
          )}
          {missingFocus && feed.status !== 'loading' && (
            <p className="feed" data-source="missing" role="alert">
              요청한 거래({missingFocus})가 이 목록에 없어요. 재생 중인 날은 24시에 마감된 뒤 오늘 검토에서 볼 수 있어요.
            </p>
          )}

          {/* 진행: 「남은 N건」을 먼저 크게, 검토한 수 · 규칙 집계는 그 아래 작게 */}
          <div className={cx('prog', !left && 'fin')}>
            <p className="pline">
              {left ? (
                <>
                  <span className="pleft">남은 <b className="serif red">{left}</b>건</span>
                  <span className="pdone">통합 목록 {totalTopK}건 중 <b className="serif ok">{done}</b>건 검토</span>
                </>
              ) : (
                `오늘 통합 목록 ${totalTopK}건을 모두 검토했습니다.`
              )}
            </p>
            <div className="pbar" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={totalTopK}>
              <span style={{ width: totalTopK ? `${(done / totalTopK) * 100}%` : '0%' }} />
            </div>
            <p className="cap">
              목록 내 규칙 적중 <b>{ruleHitInTopK}</b>건 · 목록 밖 규칙 경보 <b>{(day.outOfListTotal ?? day.outOfListRules.length).toLocaleString('ko-KR')}</b>건 (검토{' '}
              <b>{outRuleReviewedCount}</b>건)
            </p>
          </div>
        </header>

        <div className="tools">
          {/* 통합 목록 탭과 보조 탭(목록 밖 규칙 경보)을 한 줄 · 같은 모양으로, 사이에 세로 구분선만 */}
          <div className="tabrow">
            <div className="tabs" role="tablist" aria-label="통합 목록 필터">
              {mainTabs.map((f) => (
                <button
                  key={f.key}
                  role="tab"
                  aria-selected={tab === f.key}
                  className={cx(tab === f.key && 'on')}
                  onClick={() => switchTab(f.key)}
                >
                  {f.label} <span>{f.n}</span>
                </button>
              ))}
            </div>

            <div className="aux-tabs" role="tablist" aria-label="보조 목록">
              <button
                role="tab"
                aria-selected={tab === 'out_of_list'}
                className={cx('aux-btn', tab === 'out_of_list' && 'on')}
                title="보조 목록 — 모델 목록에는 없지만 모의 규칙에 걸린 거래"
                onClick={() => switchTab('out_of_list')}
              >
                목록 밖 규칙 경보 <span>{(day.outOfListTotal ?? day.outOfListRules.length).toLocaleString('ko-KR')}</span>
              </button>
            </div>
          </div>

          <div className="find">
            <input
              ref={searchBox}
              value={query}
              onChange={(e) => changeQuery(e.target.value)}
              type="search"
              aria-label="계좌번호, 금액, 거래 ID, 규칙 번호로 찾기"
              placeholder="계좌번호, 금액, 거래 ID, 규칙(R-01) 찾기"
            />
            {query ? (
              <button type="button" className="clear" onClick={() => setQuery('')}>
                지우기
              </button>
            ) : (
              <kbd>/</kbd>
            )}
          </div>
          {tab === 'out_of_list' && (day.outOfListTotal ?? 0) > day.outOfListRules.length && (
            <p className="feed" role="note">
              {day.outOfListRules.length
                ? `위험 점수 상위 ${day.outOfListRules.length}건만 보여 줘요 (전체 ${(day.outOfListTotal ?? 0).toLocaleString('ko-KR')}건)`
                : '서버에서 목록 밖 규칙 경보를 읽는 중이에요'}
            </p>
          )}
          {(query.trim() || (tab !== 'out_of_list' && criterion !== null)) && (
            <p className="found">
              {query.trim() ? '「' + query.trim() + '」 ' : ''}{tab !== 'out_of_list' && criterion !== null ? CRITERIA[criterion] + ' · ' : ''}{tab === 'out_of_list' ? outOfList.length : unifiedList.length}건
            </p>
          )}
          <div className="opts">
            {tab !== 'out_of_list' && (
              <label>
                의심 유형
                <select value={criterion ?? ''} onChange={(event) => changeCriterion(event.target.value)}>
                  <option value="">전체 유형</option>
                  {Object.entries(CRITERIA).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
            )}
            <label>
              정렬
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                <option value="score">위험 점수</option>
                <option value="time">거래 시각</option>
              </select>
            </label>
            {tab !== 'out_of_list' && (
              <label className="chk">
                <input type="checkbox" checked={grouped} onChange={(e) => setGrouped(e.target.checked)} /> 관계망끼리 모으기
              </label>
            )}
          </div>
        </div>

        <div ref={listEl} className="rows" role="listbox" aria-label="거래 목록">
          <div className="thead" aria-hidden="true">
            <span>순위</span>
            <span>시각</span>
            <span className="r">금액(달러)</span>
            <span className="r">점수</span>
            <span />
          </div>

          {tab !== 'out_of_list'
            ? unifiedList.map((c) => {
                const r = reviews[c.case_id]
                return (
                  <button
                    key={c.id}
                    data-id={c.id}
                    role="option"
                    aria-selected={c.id === selectedId}
                    className={cx('row ai', c.id === selectedId && 'on', !!r && 'done')}
                    onClick={() => setSelectedId(c.id)}
                  >
                    <span className="rank serif">#{c.rank_in_day}</span>
                    <span className="t">{hhmm(c.candidate.minute)}</span>
                    <span className="amt">{money(c.candidate.usd)}</span>
                    <span className="tag">{c.score.toFixed(2)}</span>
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
                    <span className="desc-wrap">
                      {c.rule_hits.length > 0 && (
                        <span className="rule-badges" aria-label="적중한 규칙">
                          {c.rule_hits.map((h) => (
                            <span key={h.rule_id} className="rule-badge" title={`${h.rule_id}: ${h.reason_text}`}>
                              {h.rule_id}
                            </span>
                          ))}
                        </span>
                      )}
                      <span className="desc">
                        {c.criteria.length ? c.criteria.map((cr) => CRITERIA[cr]).join(', ') : '해당하는 검토 기준 없음'}
                        {c.cluster !== NO_CLUSTER && <span className="cluster"> · 관계망 {c.cluster}</span>}
                      </span>
                    </span>
                  </button>
                )
              })
            : outOfList.map((r) => {
                const rev = reviews[outRuleKey(r)]
                return (
                  <button
                    key={r.id}
                    data-id={r.id}
                    role="option"
                    aria-selected={r.id === selectedId}
                    className={cx('row out-rule', r.id === selectedId && 'on', !!rev && 'done')}
                    onClick={() => setSelectedId(r.id)}
                  >
                    <span className="rank out">#{r.rank_in_day}</span>
                    <span className="t">{hhmm(r.minute)}</span>
                    <span className="amt">{money(r.txn.usd)}</span>
                    <span className="tag">{r.score.toFixed(2)}</span>
                    <span className="st">
                      {rev && (
                        <i
                          className={`mini serif ${rev.opinion}`}
                          title={opinionOf(rev.opinion).label}
                          aria-label={opinionOf(rev.opinion).label}
                        >
                          {opinionOf(rev.opinion).mark}
                        </i>
                      )}
                    </span>
                    <span className="desc-wrap">
                      <span className="rule-badges">
                        {r.rule_hits.map((h) => (
                          <span key={h.rule_id} className="rule-badge out" title={h.reason_text}>
                            {h.rule_id}
                          </span>
                        ))}
                      </span>
                      <span className="desc">{r.rule_hits.map((h) => h.reason_text).join(' · ')}</span>
                    </span>
                  </button>
                )
              })}

          {activeIds.length === 0 && (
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
        <p className="demo">
          {feed.source === 'sample' && feed.status !== 'loading' ? '화면 설명용 예시 거래예요. ' : '과거 거래 재생 시연. '}위험 점수는 먼저 볼 순서일 뿐 확정 판정이 아니고, 규칙 적중은 순위를 바꾸지 않아요.
        </p>

        {txn && (selectedCase || selectedOutRule) ? (
          <div key={selectedId} className="body">
            <header className="facts">
              <div className="money">
                <span className="n serif">{money(txn.usd)}</span>
                <span className="u">달러</span>
              </div>
              <div className="cell">
                <span className="k">날짜 · 시각</span>
                <span className="v serif">{day.label} {hhmm(txn.minute)}</span>
              </div>
              <div className="cell">
                <span className="k">보낸 계좌 → 받은 계좌</span>
                <span className="v serif">
                  {txn.from} → {txn.to}
                </span>
              </div>
              <div className="cell">
                <span className="k">방식</span>
                <span className="v">{formatLabel(txn.format)}</span>
              </div>
              {selectedCase && (
                <div className="seal-group">
                  <div className="seal" title={SCORE_HELP}>
                    <span className="v serif">{selectedCase.rank_in_day}위</span>
                    <span className="k">위험 점수 {selectedCase.score.toFixed(2)}</span>
                  </div>
                  {outsideReportScope(selectedCase.rank_in_day, feed.source) ? (
                    <span className="go-report-off" title={`검토·보고는 분석 의견이 준비된 상위 ${REPORT_TOP_N}건만 다뤄요`}>
                      검토·보고는 상위 {REPORT_TOP_N}건만
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="go-report"
                      onClick={() => onOpenReportReview(selectedCase.case_id)}
                    >
                      검토·보고로 이동 →
                    </button>
                  )}
                </div>
              )}
            </header>

            {selectedCase && (
              <>
                <p className="why">
                  <span>거래 번호 <b>{selectedCase.tx_id}</b></span>
                  {' · '}이날 목록 {totalTopK}건 중 <b>{selectedCase.rank_in_day}위</b>
                  {selectedCase.cluster !== NO_CLUSTER && (
                    <> · 관계망 <b className="cluster">{selectedCase.cluster}</b> (이날 {sameCluster}건)</>
                  )}
                  <span className="sum2">{selectedCase.headline}</span>
                </p>
                {/* 추적용 내부 ID — 마우스를 올리지 않아도(휴대폰 · 키보드) 펼쳐서 볼 수 있게 */}
                <details className="case-more">
                  <summary>상세 정보</summary>
                  <p>기록 번호 <b>{selectedCase.case_id}</b> <span>문의 · 감사 때 이 건을 찾는 번호</span></p>
                  <p>점수를 낸 모델 <b>{selectedCase.model_run_id}</b> <span>이 순위를 매긴 모델의 버전 이름</span></p>
                </details>

                {selectedCase.rule_hits.length > 0 && (
                  <div className="rule-hit-box" role="note" aria-label="규칙 적중 내역">
                    <span className="rh-label">적중한 규칙 (조사 근거 · 순위에 영향 없음)</span>
                    <ul>
                      {selectedCase.rule_hits.map((h) => (
                        <li key={h.rule_id}>
                          <span className="rule-badge">{h.rule_id}</span>
                          <span>{h.reason_text}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <ul className="crit" aria-label="검토 기준">
                  {ALL_CRITERIA.map((cr) => {
                    const hit = selectedCase.criteria.includes(cr)
                    const fact = caseFacts?.criteria.find((entry) => entry.id === cr)
                    // 서버 거래는 사실 요약이 와야 「아님」과 「판단 불가」를 가를 수 있다
                    const pending = feed.source === 'api' && !hit && !fact
                    const unknown = !hit && fact?.met === null
                    return (
                      <li key={cr} className={hit ? 'hit' : 'miss'} data-unknown={unknown || undefined}>
                        <span className="mark">{hit ? '해당' : unknown ? '판단 불가' : pending ? (factsError ? '확인 못 함' : '확인 중') : '미해당'}</span>
                        {criterionMark(cr)} {CRITERIA[cr]}
                        {unknown && <small>{unknownReason({ id: cr }, caseFacts?.view_bank)}</small>}
                      </li>
                    )
                  })}
                </ul>

                <div className="evidence">
                  <BrushFlow candidate={selectedCase.candidate} evidence={evidence} instant={!firstLook} />
                  <table className="tl">
                    <caption>돈이 움직인 순서</caption>
                    <tbody>
                      {timeline.map((t) => (
                        <tr key={t.id} className={cx(t.id === selectedCase.candidate.id && 'cand')}>
                          <td className="t serif">{hhmm(t.minute)}</td>
                          <td>
                            {t.from} → {t.to}
                          </td>
                          <td className="amt">{usd(t.usd)}</td>
                          <td className="fmt">{formatLabel(t.format)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {selectedOutRule && (
              <div className="out-rule-detail">
                <p className="why">
                  <b>상위 {day.k}건 목록 밖 규칙 경보</b>입니다 (그날 위험 순위 {selectedOutRule.rank_in_day}위, 점수{' '}
                  {selectedOutRule.score.toFixed(2)}). 위험 점수 상위 {day.k}건에 들지 않아 보조 탭에 따로 모았고,
                  아래에서 담당자 의견을 남길 수 있어요.
                </p>
                <div className="rule-hit-box" role="note">
                  <span className="rh-label">적중한 규칙</span>
                  <ul>
                    {selectedOutRule.rule_hits.map((h) => (
                      <li key={h.rule_id}>
                        <span className="rule-badge out">{h.rule_id}</span>
                        <span>{h.reason_text}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            <section className="hist" aria-label={historyTitle}>
              <h2 className="serif">{historyTitle}</h2>
              <dl>
                {[txn.from, txn.to].map((a) => (
                  <div key={a} className="pair">
                    <dt className="serif">{a}</dt>
                    <dd>
                      {feed.source === 'api' ? queueLine(a, day.cases) : historyLine(a)}{' '}
                      <button type="button" className="link" onClick={() => changeQuery(a)}>
                        오늘 목록에서 찾기
                      </button>
                    </dd>
                  </div>
                ))}
              </dl>
              {feed.source === 'api' && <p className="sum2">이날보다 앞선 경보 이력은 서버가 주지 않아 보여 주지 않아요.</p>}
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
          <p className="pick serif">목록에서 거래를 고르세요.</p>
        )}

        {/* 판단: 화면 아래에 늘 고정 (통합 목록 + 목록 밖 규칙 경보 모두 의견 입력 가능) */}
        {feed.status !== 'loading' && (selectedCase || selectedOutRule) && (
          <form
            className="decide"
            onSubmit={(e) => {
              e.preventDefault()
              void save()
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
                  data-opinion={o.value}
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
            <div className="act">
              <button type="submit" className="save" disabled={!canSave}>
                {saving ? '저장 중' : last ? '고친 의견 저장' : '의견 저장'}
              </button>
              {/* 저장된 결정 각인: BE 저장이 성공한 순간에만 내려앉는 모션 */}
              {last && (
                <DecisionStamp key={`${activeItemId}-${savedVersion}`} opinion={last.opinion} by={last.by}
                  animate={justSaved === activeItemId} />
              )}
            </div>
            {(saveError || loadError) && (
              <p className="save-error" role="alert">
                {saveError ? `서버에 저장하지 못했어요: ${saveError}` : `서버에 저장된 의견을 읽지 못했어요: ${loadError}`}
              </p>
            )}
            <p className="warn" role="note">
              <span className="ju serif" aria-hidden="true">
                注
              </span>
              고객에게 연락하기 전에 누설 위험을 확인하세요. 의심거래를 검토하거나 보고한 사실은 고객에게 알리면 안
              됩니다.
            </p>
          </form>
        )}
      </div>
    </section>
  )
}