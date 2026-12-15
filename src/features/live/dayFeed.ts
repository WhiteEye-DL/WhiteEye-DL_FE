import { useEffect, useState, useSyncExternalStore } from 'react'
import { ApiError, getCaseFacts, getDays, getQueue, getRelated, getRuleOutside } from '../../api'
import type { DayQueue, Row } from '../../api'
import { CRITERIA, DAYS } from '../../data/sample'
import type { CaseFacts, Day, OutOfListRuleAlert, Txn, UnifiedCase } from '../../types'
import { caseIdFor, replayMinute } from '../flow/replayRows'

/**
 * 오늘 검토 목록의 공급원.
 * BE가 응답하면 마감된 날의 확정 목록(GET /days/{day}/queue)을 쓰고,
 * BE가 없거나 마감된 날이 하나도 없으면 화면 안의 시연 데이터(data/sample)로 돌아간다.
 */
export type FeedSource = 'api' | 'sample'
export type FeedState = { status: 'loading' | 'ready'; source: FeedSource; days: Day[]; note: string | null }

const SAMPLE: FeedState = { status: 'ready', source: 'sample', days: DAYS, note: null }

/** 관계망 묶음이 없는 거래에 붙이는 이름 */
export const NO_CLUSTER = '묶음 없음'

function dayLabel(day: string): string {
  const [, month, date] = day.split('-').map(Number)
  return `${month}월 ${date}일`
}

function txnOf(row: Row, day: string): Txn {
  return {
    id: row.tx_id,
    minute: replayMinute(row.timestamp, day),
    from: row.sender,
    to: row.receiver,
    usd: Math.round(row.amount_usd * 100) / 100, // 원본은 소수 여러 자리라 센트까지만 보인다
    format: row.payment_format,
  }
}

function headlineOf(row: Row): string {
  const met = row.criteria.map((id) => CRITERIA[id]).filter(Boolean)
  if (met.length) return `${met.join(' · ')} 정황이 보여요.`
  if (row.rule_hits.length) return '규칙 경보가 걸린 거래예요.'
  return '규칙에는 안 걸리고 모델 점수로만 올라온 거래예요.'
}

export function rowToCase(row: Row, day: string, modelRunId: string): UnifiedCase {
  return {
    id: row.tx_id,
    tx_id: row.tx_id,
    case_id: caseIdFor(day, row.tx_id),
    name: '거래 ' + row.tx_id,
    score: row.score ?? 0,
    rank_in_day: row.rank ?? 0,
    model_run_id: modelRunId,
    criteria: row.criteria,
    cluster: row.cluster_id ?? NO_CLUSTER,
    headline: headlineOf(row),
    candidate: txnOf(row, day),
    evidence: [],
    rule_hits: row.rule_hits.map((hit) => ({ rule_id: hit.rule_id, reason_text: hit.reason })),
  }
}

export function rowToOutOfList(row: Row, day: string): OutOfListRuleAlert {
  const txn = txnOf(row, day)
  return {
    id: row.tx_id,
    tx_id: row.tx_id,
    minute: txn.minute,
    score: row.score ?? 0,
    rank_in_day: row.rank ?? 0,
    rule_hits: row.rule_hits.map((hit) => ({ rule_id: hit.rule_id, reason_text: hit.reason })),
    txn,
  }
}

/** 목록 밖 규칙 경보는 하루 수만 건이라(9/7 실데이터 28,212건) 점수 상위 일부만 화면에 싣는다. */
export const OUT_OF_LIST_SHOWN = 500

export function queueToDay(queue: DayQueue): Day {
  return {
    key: queue.day,
    label: dayLabel(queue.day),
    k: queue.k,
    cases: queue.items.map((row) => rowToCase(row, queue.day, queue.model_run_id)),
    outOfListRules: [],
    outOfListTotal: queue.n_rule_outside,
  }
}

export function withRuleOutside(day: Day, outside: DayQueue): Day {
  const top = [...outside.items]
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || (a.rank ?? 0) - (b.rank ?? 0))
    .slice(0, OUT_OF_LIST_SHOWN)
  return { ...day, outOfListRules: top.map((row) => rowToOutOfList(row, day.key)), outOfListTotal: outside.items.length }
}

/** BE에서 마감된 날의 확정 목록만 모은다. 마감 전(409)인 날은 건너뛴다. 목록 밖 경보는 loadRuleOutside가 뒤에서 채운다. */
export async function loadFeed(signal?: AbortSignal): Promise<FeedState> {
  let available: string[]
  try {
    available = await getDays(signal)
  } catch {
    return { ...SAMPLE, note: '서버에 연결하지 못해 예시를 보여 줘요.' }
  }
  const days: Day[] = []
  let notClosed = 0
  for (const day of available) {
    try {
      days.push(queueToDay(await getQueue(day, signal)))
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) notClosed += 1
      else throw error
    }
  }
  if (!days.length) {
    const why = notClosed ? '아직 마감된 날이 없어서' : '서버에 재생할 날이 없어서'
    return { ...SAMPLE, note: `${why} 예시를 보여 주고 있어요. 거래 흐름에서 하루를 24시까지 재생하면 그날 위험 점수 상위 거래로 만든 확정 목록으로 바뀌어요.` }
  }
  return { status: 'ready', source: 'api', days, note: null }
}

let state: FeedState = { ...SAMPLE, status: 'loading' }
let started = false
const listeners = new Set<() => void>()

function publish(next: FeedState) {
  state = next
  listeners.forEach((listener) => listener())
}

/** 목록을 먼저 띄운 뒤, 날마다 목록 밖 규칙 경보를 받아 끼워 넣는다. */
async function loadRuleOutside(feed: FeedState) {
  for (const day of feed.days) {
    try {
      const outside = await getRuleOutside(day.key)
      if (state.source !== 'api') return
      publish({ ...state, days: state.days.map((entry) => (entry.key === day.key ? withRuleOutside(entry, outside) : entry)) })
    } catch {
      // 목록 밖 경보를 못 읽어도 확정 목록은 그대로 쓴다.
    }
  }
}

export function refreshFeed() {
  started = true
  loadFeed().then(
    (feed) => {
      // 목록 밖 경보는 조금 뒤에 다시 온다. 그동안 비우면 보던 거래가 사라지므로 같은 날의 앞 목록을 둔다
      const before = state.source === 'api' ? state.days : []
      publish({ ...feed, days: feed.days.map((day) => {
        const old = before.find((entry) => entry.key === day.key)
        return old && !day.outOfListRules.length ? { ...day, outOfListRules: old.outOfListRules } : day
      }) })
      if (feed.source === 'api') void loadRuleOutside(feed)
    },
    () => publish({ ...SAMPLE, note: '서버 응답을 읽지 못해 예시를 보여 줘요.' }),
  )
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (!started) refreshFeed()
  return () => listeners.delete(listener)
}

/** 화면이 쓰는 날 목록. 처음 부를 때 한 번 BE를 읽는다. */
export function useFeed(): FeedState {
  return useSyncExternalStore(subscribe, () => state, () => state)
}

/** 테스트용: 공급 상태를 처음으로 되돌린다. */
export function resetFeedForTest(next?: FeedState) {
  state = next ?? { ...SAMPLE, status: 'loading' }
  started = !!next
}

export function findCaseIn(days: Day[], caseId: string) {
  for (const day of days) {
    const item = day.cases.find((entry) => entry.case_id === caseId || entry.id === caseId)
    if (item) return { dayKey: day.key, dayLabel: day.label, item }
  }
  return null
}

/** BE 목록에서 온 거래는 근거 거래(관련 거래)를 따로 읽는다. 시연 데이터는 이미 들어 있다. */
export function useEvidence(item: UnifiedCase | null, source: FeedSource): Txn[] {
  const [loaded, setLoaded] = useState<{ id: string; txns: Txn[] } | null>(null)
  const id = source === 'api' && item ? item.tx_id : null
  useEffect(() => {
    if (!id || !item) return
    const controller = new AbortController()
    const day = item.case_id.slice(2, 10).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3')
    getRelated(id, controller.signal).then(
      (related) => setLoaded({ id, txns: related.related.map((entry) => txnOf(entry.row, day)) }),
      () => setLoaded({ id, txns: [] }),
    )
    return () => controller.abort()
  }, [id, item])
  if (!item) return []
  if (source !== 'api') return item.evidence
  return loaded?.id === item.tx_id ? loaded.txns : []
}

/** 어느 은행에서 보이는 거래인지. 값을 못 읽었으면(undefined) 짐작하지 않고 null을 준다. */
export function viewLabel(viewBank: string | null | undefined): string | null {
  if (viewBank === undefined) return null
  return viewBank === null ? '전체 시야' : `${viewBank} 은행 시야`
}

/** 서빙 데이터의 은행 시야. 서버마다 하나라 한 번 읽으면 다시 묻지 않는다. 아직 모르면 undefined. */
export function useViewBank(txId: string | null): string | null | undefined {
  const [viewBank, setViewBank] = useState<string | null | undefined>(undefined)
  const ask = viewBank === undefined ? txId : null
  useEffect(() => {
    if (!ask) return
    const controller = new AbortController()
    getCaseFacts(ask, controller.signal).then(
      (facts) => { if (!controller.signal.aborted) setViewBank(facts.view_bank ?? null) },
      () => {}, // 못 읽으면 시야 설명만 빠진다. 목록이 바뀌면 다시 묻는다
    )
    return () => controller.abort()
  }, [ask])
  return viewBank
}

/** BE 목록에서 온 거래는 서버가 계산한 거래 사실 요약(CaseFacts)을 읽는다. */
export function useCaseFacts(txId: string | null): { facts: CaseFacts | null; error: string | null } {
  const [result, setResult] = useState<{ id: string; facts: CaseFacts | null; error: string | null } | null>(null)
  useEffect(() => {
    if (!txId) return
    const controller = new AbortController()
    getCaseFacts(txId, controller.signal).then(
      (facts) => setResult({ id: txId, facts, error: null }),
      (error: unknown) => {
        if (controller.signal.aborted) return
        setResult({ id: txId, facts: null, error: error instanceof Error ? error.message : '거래 사실 요약을 읽지 못했어요.' })
      },
    )
    return () => controller.abort()
  }, [txId])
  if (!txId || result?.id !== txId) return { facts: null, error: null }
  return { facts: result.facts, error: result.error }
}
