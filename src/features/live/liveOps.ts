import { useEffect, useState } from 'react'
import { getReplayState, getReviews } from '../../api'
import { demoOpsSource, OPS_REFRESH_MS, type OpsSnapshot } from '../ops/opsSource'

/**
 * 운영 상태를 Prometheus에서 읽는다. Grafana 「WhiteEye 운영」 대시보드와 같은 식(PromQL)을 쓰므로
 * 화면 숫자와 Grafana 숫자가 같다. Prometheus가 없으면 시연 값으로 돌아가고 이유를 보여 준다.
 * 개발 서버는 /prom → localhost:9090 프록시, 배포는 VITE_PROMETHEUS_URL.
 */
export const PROM_QUERIES = {
  budget: '1 - (whiteeye:freshness_bad_ratio:rate30m / 0.01)',
  missing: 'max(whiteeye_reconcile_missing) or vector(0)',
  duplicate: 'max(whiteeye_reconcile_duplicate) or vector(0)',
  futureLeak: 'sum(whiteeye_future_leak_total) or vector(0)',
  closeMismatch: 'max(whiteeye_close_mismatch) or vector(0)',
  reviewP95: 'whiteeye:review_p95_seconds:5m',
  throughput: 'sum(rate(whiteeye_txn_published_total[30s]))',
  kafkaLag: 'sum by (topic) (kafka_consumergroup_lag{consumergroup=~"whiteeye-.*"})',
  transactionLag: 'sum(kafka_consumergroup_lag{consumergroup=~"whiteeye-.*", topic=~"(.*\\\\.)?transactions"})',
  delay: 'sum by (le) (rate(whiteeye_watermark_lag_hist_seconds_bucket[30s]))',
  scorerP95: 'histogram_quantile(0.95, sum by (le) (rate(whiteeye_tick_duration_seconds_bucket[1m])))',
} as const

export function promBase() {
  return import.meta.env.VITE_PROMETHEUS_URL?.trim().replace(/\/+$/, '') || '/prom'
}

type Sample = { metric: Record<string, string>; value: [number, string] }
type Series = { metric: Record<string, string>; values: [number, string][] }

async function promGet<T>(path: string, params: Record<string, string>): Promise<T> {
  const url = promBase() + path + '?' + new URLSearchParams(params).toString()
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Prometheus ${response.status}`)
  const body = await response.json() as { status: string; data: T; error?: string }
  if (body.status !== 'success') throw new Error(body.error ?? 'Prometheus 응답 오류')
  return body.data
}

const instant = (query: string) => promGet<{ result: Sample[] }>('/api/v1/query', { query }).then((d) => d.result)

function range(query: string, minutes: number, step: number) {
  const end = Date.now() / 1000
  return promGet<{ result: Series[] }>('/api/v1/query_range', {
    query, start: String(end - minutes * 60), end: String(end), step: String(step),
  }).then((d) => d.result)
}

const num = (value: string | undefined) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}
const first = (samples: Sample[]) => (samples.length ? num(samples[0].value[1]) : null)
const valuesOf = (series: Series[]) => (series[0]?.values ?? []).map(([, v]) => num(v))

const LE_LABEL: Record<string, string> = { '+Inf': '>60' }

/** 누적 구간(le)별 비율을 「구간마다 몇 틱」으로 바꾼다 — 5초 넘는 구간은 목표 밖 */
export function toDelayBuckets(samples: Sample[]): OpsSnapshot['delayBuckets'] {
  const sorted = samples
    .map((s) => ({ le: s.metric.le, value: num(s.value[1]) }))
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
  /** BE에 불러온 재생 날짜 · 그날 저장된 의견 수 (BE를 못 읽으면 null) */
  day: { day: string; savedOpinions: number } | null
  /** 시연 값일 때 이유, Prometheus일 때 빠진 지표 안내 */
  note: string | null
}

export async function readPrometheusOps(): Promise<{ snapshot: OpsSnapshot; missing: string[] }> {
  const [budget, missing, duplicate, futureLeak, closeMismatch, reviewP95, throughput, kafkaLag, lagSeries,
    delay, scorerP95, alerts] = await Promise.all([
    instant(PROM_QUERIES.budget), instant(PROM_QUERIES.missing), instant(PROM_QUERIES.duplicate),
    instant(PROM_QUERIES.futureLeak), instant(PROM_QUERIES.closeMismatch),
    range(PROM_QUERIES.reviewP95, 2, 5), range(PROM_QUERIES.throughput, 3, 5),
    instant(PROM_QUERIES.kafkaLag), range(PROM_QUERIES.transactionLag, 2, 5),
    instant(PROM_QUERIES.delay), instant(PROM_QUERIES.scorerP95),
    promGet<{ alerts: PromAlert[] }>('/api/v1/alerts', {}).then((d) => d.alerts),
  ])
  // 토픽 이름은 compose에서 `whiteeye.alerts` · `whiteeye.transactions` — 끝 이름으로 찾는다
  const lagOf = (topic: string) => num(kafkaLag.find((s) => s.metric.topic === topic || s.metric.topic?.endsWith('.' + topic))?.value[1])
  const gaps: string[] = []
  const budgetValue = first(budget)
  if (budgetValue === null) gaps.push('신선도 오류 예산(재생 30분 전)')
  if (!kafkaLag.length) gaps.push('Kafka lag(kafka-exporter)')
  const review = valuesOf(reviewP95)
  if (!review.length) gaps.push('의견 저장 p95(저장 기록 없음)')
  return {
    missing: gaps,
    snapshot: {
      throughput: valuesOf(throughput).map(Math.round),
      transactionLag: valuesOf(lagSeries).map(Math.round),
      alertLag: lagOf('alerts'),
      scorerP95: first(scorerP95) ?? 0,
      reviewP95: review,
      freshnessBudget: budgetValue === null ? 100 : Math.max(0, Math.min(100, Math.round(budgetValue * 100))),
      reconcile: {
        missing: first(missing) ?? 0,
        duplicate: first(duplicate) ?? 0,
        unexpected: (first(futureLeak) ?? 0) + (first(closeMismatch) ?? 0),
      },
      delayBuckets: toDelayBuckets(delay),
      alerts: toOpsAlerts(alerts),
    },
  }
}

const demo = (note: string): LiveOps => ({ source: 'sample', snapshot: demoOpsSource.snapshot(), day: null, note })

/** 지금 BE가 재생 중인 날과 그날 저장된 의견 수 — 파이프라인 띠의 「거래 원본」 · 「기록」 칸 */
async function readBeDay(): Promise<LiveOps['day']> {
  try {
    const state = await getReplayState()
    const reviews = await getReviews(state.day)
    return { day: state.day, savedOpinions: reviews.length }
  } catch {
    return null
  }
}

/** 5초마다 Prometheus를 읽는다. 실패하면 시연 값 + 이유 */
export function useLiveOps(): LiveOps {
  const [state, setState] = useState<LiveOps>(() => demo('Prometheus에 연결하는 중이에요'))
  useEffect(() => {
    let alive = true
    let tick = 0
    const run = async () => {
      try {
        const [{ snapshot, missing }, day] = await Promise.all([readPrometheusOps(), readBeDay()])
        if (alive) setState({ source: 'prometheus', snapshot, day, note: missing.length ? `아직 값이 없는 지표: ${missing.join(' · ')}` : null })
      } catch (error) {
        tick += 1
        if (alive) {
          setState({
            source: 'sample',
            snapshot: demoOpsSource.snapshot({ playing: true, speed: 10, minute: 571 + tick }),
            day: null,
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
