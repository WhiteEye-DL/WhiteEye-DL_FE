import { useEffect, useState } from 'react'
import { getReplayState, getReviews } from '../../api'
import { demoOpsSource, OPS_REFRESH_MS, type CloseCheck, type OpsSnapshot } from '../ops/opsSource'

/**
 * 운영 상태를 Prometheus에서 읽는다. Grafana 「WhiteEye 운영」 대시보드와 같은 식(PromQL)을 쓰므로
 * 화면 숫자와 Grafana 숫자가 같다. 단 정합성은 Grafana의 `or vector(0)`을 뺐다 — audit이 꺼져도 0(이상 없음)으로
 * 보이지 않게, 값이 없으면 null로 두고 화면은 「—」로 보여 준다. Prometheus가 처음부터 없으면 시연 값으로 돌아가고 이유를 보여 준다.
 * 개발 서버는 /prom → localhost:9090 프록시, 배포는 VITE_PROMETHEUS_URL.
 */
export const PROM_QUERIES = {
  budget: '1 - (whiteeye:freshness_bad_ratio:rate30m / 0.01)',
  missing: 'max(whiteeye_reconcile_missing)',
  duplicate: 'max(whiteeye_reconcile_duplicate)',
  futureLeak: 'sum(whiteeye_future_leak_total)',
  closeMismatch: 'max(whiteeye_close_mismatch)',
  reviewP95: 'whiteeye:review_p95_seconds:5m',
  throughput: 'sum(rate(whiteeye_txn_published_total[30s]))',
  kafkaLag: 'sum by (topic) (kafka_consumergroup_lag{consumergroup=~"whiteeye-.*"})',
  transactionLag: 'sum(kafka_consumergroup_lag{consumergroup=~"whiteeye-.*", topic=~"(.*\\\\.)?transactions"})',
  delay: 'sum by (le) (rate(whiteeye_watermark_lag_hist_seconds_bucket[30s]))',
  scorerP95: 'histogram_quantile(0.95, sum by (le) (rate(whiteeye_tick_duration_seconds_bucket[1m])))',
} as const

/**
 * 거래 날짜별 마감 점검 — 날마다 Prometheus에 남은 마지막 값. audit는 날이 바뀌면 앞 날 시계열을 지우고(BE #47),
 * 미래 행 수는 계수기라 api가 다시 뜨면 0부터 세므로 기간 중 최고값으로 본다.
 */
export const CLOSE_CHECK_WINDOW = '14d'
export const CLOSE_QUERIES = {
  missing: `max by (day) (last_over_time(whiteeye_reconcile_missing{day!=""}[${CLOSE_CHECK_WINDOW}]))`,
  duplicate: `max by (day) (last_over_time(whiteeye_reconcile_duplicate{day!=""}[${CLOSE_CHECK_WINDOW}]))`,
  nextDay: `sum by (day) (max_over_time(whiteeye_future_leak_total{day!=""}[${CLOSE_CHECK_WINDOW}]))`,
  closeMismatch: `max by (day) (last_over_time(whiteeye_close_mismatch{day!=""}[${CLOSE_CHECK_WINDOW}]))`,
} as const

export function promBase() {
  return import.meta.env.VITE_PROMETHEUS_URL?.trim().replace(/\/+$/, '') || '/prom'
}

type Sample = { metric: Record<string, string>; value: [number, string] }
type Series = { metric: Record<string, string>; values: [number, string][] }

async function promGet<T>(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const url = promBase() + path + '?' + new URLSearchParams(params).toString()
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Prometheus ${response.status}`)
  const body = await response.json() as { status: string; data: T; error?: string }
  if (body.status !== 'success') throw new Error(body.error ?? 'Prometheus 응답 오류')
  return body.data
}

const instant = (query: string, signal?: AbortSignal) =>
  promGet<{ result: Sample[] }>('/api/v1/query', { query }, signal).then((d) => d.result)

/** 시계열을 값 목록으로. 중간에 끊겨 최근 값이 없으면 끝에 null을 붙여 옛 값이 「지금」으로 보이지 않게 한다 */
async function range(query: string, minutes: number, step: number, signal?: AbortSignal): Promise<(number | null)[]> {
  const end = Date.now() / 1000
  const { result } = await promGet<{ result: Series[] }>('/api/v1/query_range', {
    query, start: String(end - minutes * 60), end: String(end), step: String(step),
  }, signal)
  const points = result[0]?.values ?? []
  const values = points.map(([, v]) => num(v))
  return points.length && end - points[points.length - 1][0] > step * 2 ? [...values, null] : values
}

/** 숫자가 아니면(NaN · 없음) null — 0으로 바꾸면 이상 없음으로 보인다 */
const num = (value: string | undefined) => {
  const n = Number(value ?? NaN)
  return Number.isFinite(n) ? n : null
}
const first = (samples: Sample[]) => num(samples[0]?.value[1])
const rounded = (values: (number | null)[]) => values.map((v) => (v === null ? null : Math.round(v)))

const LE_LABEL: Record<string, string> = { '+Inf': '>60' }

/** 누적 구간(le)별 비율을 「구간마다 몇 틱」으로 바꾼다 — 5초 넘는 구간은 목표 밖 */
export function toDelayBuckets(samples: Sample[]): OpsSnapshot['delayBuckets'] {
  const sorted = samples
    .map((s) => ({ le: s.metric.le, value: num(s.value[1]) ?? 0 }))
    .sort((a, b) => (a.le === '+Inf' ? 1 : b.le === '+Inf' ? -1 : Number(a.le) - Number(b.le)))
  let previous = 0
  return sorted.map(({ le, value }) => {
    const count = Math.max(0, value - previous)
    previous = value
    return { label: LE_LABEL[le] ?? '≤' + le, count: Math.round(count * 30), overTarget: le === '+Inf' || Number(le) > 5 }
  })
}

type PromAlert = { labels: Record<string, string>; annotations: Record<string, string>; state: string; activeAt?: string }

const hhmm = (iso?: string) => {
  if (!iso) return '--:--'
  return new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Seoul' })
}

export function toOpsAlerts(alerts: PromAlert[]): OpsSnapshot['alerts'] {
  return alerts
    .map((a) => ({
      time: hhmm(a.activeAt),
      title: a.annotations.summary ?? a.labels.alertname,
      rule: a.labels.alertname,
      detail: a.state === 'pending' ? '조건을 만족한 채 기다리는 중(아직 알림 전)' : a.annotations.description,
      active: a.state === 'firing',
      pending: a.state === 'pending',
    }))
    .sort((a, b) => Number(b.active) - Number(a.active) || b.time.localeCompare(a.time))
}

export type LiveOps = {
  source: 'prometheus' | 'sample'
  snapshot: OpsSnapshot
  /** BE 재생 날짜 · 마감 여부 · 저장된 의견 수 */
  day: { day: string; closed: boolean; savedOpinions: number | null } | null
  /** 시연 값일 때 이유, Prometheus일 때 빠진 지표 안내 */
  note: string | null
  /** 마지막 갱신에 실패해 앞서 읽은 값을 보여 주는 중 */
  stale?: boolean
}

/** 날짜별 마감 점검 — 값마다 날짜로 묶고 날짜 순으로 */
export async function readCloseChecks(signal?: AbortSignal): Promise<CloseCheck[]> {
  const keys = Object.keys(CLOSE_QUERIES) as (keyof typeof CLOSE_QUERIES)[]
  const results = await Promise.all(keys.map((key) => instant(CLOSE_QUERIES[key], signal)))
  const rows = new Map<string, CloseCheck>()
  keys.forEach((key, i) => {
    for (const sample of results[i]) {
      const day = sample.metric.day
      if (!day) continue
      const row = rows.get(day) ?? { day, missing: null, duplicate: null, nextDay: null, closeMismatch: null }
      row[key] = num(sample.value[1])
      rows.set(day, row)
    }
  })
  return [...rows.values()].sort((a, b) => a.day.localeCompare(b.day))
}

export async function readPrometheusOps(signal?: AbortSignal): Promise<{ snapshot: OpsSnapshot; missing: string[] }> {
  const [budget, missing, duplicate, futureLeak, closeMismatch, reviewP95, throughput, kafkaLag, lagSeries,
    delay, scorerP95, alerts] = await Promise.all([
    instant(PROM_QUERIES.budget, signal), instant(PROM_QUERIES.missing, signal), instant(PROM_QUERIES.duplicate, signal),
    instant(PROM_QUERIES.futureLeak, signal), instant(PROM_QUERIES.closeMismatch, signal),
    range(PROM_QUERIES.reviewP95, 2, 5, signal), range(PROM_QUERIES.throughput, 3, 5, signal),
    instant(PROM_QUERIES.kafkaLag, signal), range(PROM_QUERIES.transactionLag, 2, 5, signal),
    instant(PROM_QUERIES.delay, signal), instant(PROM_QUERIES.scorerP95, signal),
    promGet<{ alerts: PromAlert[] }>('/api/v1/alerts', {}, signal).then((d) => d.alerts),
  ])
  // 토픽 이름은 compose에서 `whiteeye.alerts` · `whiteeye.transactions` — 끝 이름으로 찾는다
  const lagOf = (topic: string) => num(kafkaLag.find((s) => s.metric.topic === topic || s.metric.topic?.endsWith('.' + topic))?.value[1])
  const gaps: string[] = []
  const budgetValue = first(budget)
  if (budgetValue === null) gaps.push('신선도 오류 예산 — 재생을 30분쯤 돌려야 계산돼요')
  // 마감 불일치는 하루를 마감해야 생기는 값이라 없어도 정상 — 미래 근거가 없으면(api 수집 끊김) 모르는 것으로 둔다
  const leak = first(futureLeak)
  const reconcile = {
    missing: first(missing),
    duplicate: first(duplicate),
    unexpected: leak === null ? null : leak + (first(closeMismatch) ?? 0),
  }
  if (Object.values(reconcile).includes(null)) gaps.push('정합성 — 기록(audit) · API 쪽 값을 아직 못 읽었어요')
  if (!kafkaLag.length) gaps.push('Kafka lag — 대기열 수집기(kafka-exporter)가 응답하지 않아요')
  if ((reviewP95.at(-1) ?? null) === null) gaps.push('의견 저장 시간 — 최근에 저장한 의견이 없어요')
  if ((throughput.at(-1) ?? null) === null) gaps.push('초당 거래 — 재생 중에만 나와요')
  const tickP95 = first(scorerP95)
  if (tickP95 === null) gaps.push('점수 계산 시간 — 점수 계산(scorer)이 아직 처리한 거래가 없어요')
  if (!delay.length) gaps.push('처리 지연 분포 — 재생을 시작하면 쌓여요')
  return {
    missing: gaps,
    snapshot: {
      throughput: rounded(throughput),
      transactionLag: rounded(lagSeries),
      alertLag: lagOf('alerts'),
      scorerP95: tickP95,
      reviewP95,
      freshnessBudget: budgetValue === null ? null : Math.max(0, Math.min(100, Math.round(budgetValue * 100))),
      reconcile,
      closeChecks: null,
      delayBuckets: toDelayBuckets(delay),
      alerts: toOpsAlerts(alerts),
    },
  }
}

const demo = (note: string): LiveOps => ({ source: 'sample', snapshot: demoOpsSource.snapshot(), day: null, note })

/** 지금 BE가 재생 중인 날과 그날 저장된 의견 수 — 파이프라인 띠의 「거래 원본」 · 「기록」 칸 */
async function readBeDay(signal?: AbortSignal): Promise<LiveOps['day']> {
  try {
    const state = await getReplayState(signal)
    const savedOpinions = await getReviews(state.day, signal).then((reviews) => reviews.length, () => null)
    return { day: state.day, closed: state.closed, savedOpinions }
  } catch {
    return null
  }
}

/** 다음 갱신 전에 끊어 멈춘 요청이 쌓이지 않게 한다 */
const TIMEOUT_MS = OPS_REFRESH_MS - 1_000
const CLOSE_REFRESH_MS = 30_000

/** 5초마다 Prometheus를 읽는다. 한 번도 못 읽었으면 시연 값 + 이유, 읽은 적이 있으면 마지막 값 + 「갱신 실패」 */
export function useLiveOps(): LiveOps {
  const [state, setState] = useState<LiveOps>(() => demo('Prometheus에 연결하는 중이에요'))
  useEffect(() => {
    let alive = true
    let tick = 0
    let last: { state: LiveOps; at: string } | null = null
    // 날짜별 마감 점검은 14일 기록을 훑어서 30초에 한 번만 읽고, 못 읽으면 앞서 읽은 표를 둔다
    let close: { rows: CloseCheck[] | null; at: number } = { rows: null, at: 0 }
    const readClose = async () => {
      if (Date.now() - close.at < CLOSE_REFRESH_MS) return close.rows
      try {
        close = { rows: await readCloseChecks(AbortSignal.timeout(TIMEOUT_MS)), at: Date.now() }
      } catch {
        close = { ...close, at: Date.now() }
      }
      return close.rows
    }
    const run = async () => {
      const readDay = readBeDay(AbortSignal.timeout(TIMEOUT_MS))
      try {
        const [{ snapshot: read, missing }, day, closeChecks] = await Promise.all([
          readPrometheusOps(AbortSignal.timeout(TIMEOUT_MS)), readDay, readClose(),
        ])
        const snapshot = { ...read, closeChecks }
        if (!day) missing.push('재생 날짜 · 마감 상태 — 서버에서 못 읽었어요')
        if (day?.savedOpinions === null) missing.push('의견 수 — 서버에서 못 읽었어요')
        const next: LiveOps = { source: 'prometheus', snapshot, day, note: missing.length ? `「—」로 비어 있는 칸 — ${missing.join(' / ')}` : null }
        last = { state: next, at: new Date().toLocaleTimeString('ko-KR', { hour12: false }) }
        if (alive) setState(next)
      } catch (error) {
        const day = await readDay
        tick += 1
        if (!alive) return
        if (last) {
          setState({
            ...last.state, day, stale: true,
            note: `지표 갱신 실패 — ${last.at}에 읽은 마지막 값이에요 (${error instanceof Error ? error.message : '연결 실패'})`,
          })
        } else {
          setState({
            source: 'sample',
            snapshot: demoOpsSource.snapshot({ playing: true, speed: 10, minute: 571 + tick }),
            day,
            note: `Prometheus를 읽지 못해 시연 값이에요 (${error instanceof Error ? error.message : '연결 실패'}). compose를 띄우면 실제 값으로 바뀌어요`,
          })
        }
      }
    }
    void run()
    const timer = window.setInterval(run, OPS_REFRESH_MS)
    return () => { alive = false; window.clearInterval(timer) }
  }, [])
  return state
}
