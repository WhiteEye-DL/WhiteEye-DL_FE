// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PROM_QUERIES, readPrometheusOps, toDelayBuckets, toOpsAlerts } from '../src/features/live/liveOps'
import { OpsPage } from '../src/features/ops/OpsPage'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const vec = (value: number, metric: Record<string, string> = {}) => ({ metric, value: [0, String(value)] })
const series = (...values: number[]) => [{ metric: {}, values: values.map((v, i) => [i, String(v)]) }]

/** PromQL 식마다 정해 둔 답을 돌려주는 가짜 Prometheus */
function fakeProm(overrides: Partial<Record<string, unknown>> = {}) {
  const answers: Record<string, unknown> = {
    [PROM_QUERIES.budget]: [vec(0.87)],
    [PROM_QUERIES.missing]: [vec(0)],
    [PROM_QUERIES.duplicate]: [vec(1)],
    [PROM_QUERIES.futureLeak]: [vec(0)],
    [PROM_QUERIES.closeMismatch]: [vec(0)],
    [PROM_QUERIES.reviewP95]: series(0.12, 0.18),
    [PROM_QUERIES.throughput]: series(400, 420),
    [PROM_QUERIES.kafkaLag]: [vec(12, { topic: 'whiteeye.transactions' }), vec(3, { topic: 'whiteeye.alerts' })],
    [PROM_QUERIES.delay]: [vec(0.5, { le: '1' }), vec(1, { le: '5' }), vec(1.1, { le: '8' }), vec(1.1, { le: '+Inf' })],
    [PROM_QUERIES.scorerP95]: [vec(0.21)],
    ...overrides,
  }
  return vi.fn(async (input: string) => {
    const url = new URL(input, 'http://x')
    if (url.pathname.startsWith('/api/')) return new Response('', { status: 503 }) // BE는 꺼져 있다고 둠
    if (url.pathname.endsWith('/api/v1/alerts')) {
      return Response.json({ status: 'success', data: { alerts: [
        { labels: { alertname: 'WhiteEyeScorerLag' }, annotations: { summary: 'scorer 처리 지연이 300초를 넘음' }, state: 'firing', activeAt: '2026-12-12T12:30:00Z' },
      ] } })
    }
    const query = url.searchParams.get('query') ?? ''
    const result = answers[query] ?? (url.pathname.endsWith('query_range') ? series(15, 12) : [])
    return Response.json({ status: 'success', data: { result } })
  })
}

describe('운영 상태 — Prometheus 연결', () => {
  it('Grafana와 같은 식으로 읽어 화면 값으로 바꾼다', async () => {
    vi.stubGlobal('fetch', fakeProm())
    const { snapshot, missing } = await readPrometheusOps()
    expect(missing).toEqual([])
    expect(snapshot.freshnessBudget).toBe(87)
    expect(snapshot.reconcile).toEqual({ missing: 0, duplicate: 1, unexpected: 0 })
    expect(snapshot.throughput).toEqual([400, 420])
    expect(snapshot.alertLag).toBe(3)
    expect(snapshot.alerts[0]).toMatchObject({ rule: 'WhiteEyeScorerLag', active: true, time: '21:30' })
  })

  it('누적 구간을 구간별 틱 수로 바꾸고, 5초 넘는 구간은 목표 밖으로 칠한다', () => {
    const buckets = toDelayBuckets([vec(1, { le: '5' }) as never, vec(0.5, { le: '1' }) as never, vec(1.1, { le: '+Inf' }) as never])
    expect(buckets.map((b) => b.label)).toEqual(['≤1', '≤5', '>60'])
    expect(buckets.map((b) => b.count)).toEqual([15, 15, 3])
    expect(buckets.map((b) => b.overTarget)).toEqual([false, false, true])
  })

  it('알림 전(pending) 경보는 진행 중으로 세지 않는다', () => {
    const [a] = toOpsAlerts([{ labels: { alertname: 'WhiteEyePendingAfterClose' }, annotations: {}, state: 'pending' }])
    expect(a).toMatchObject({ active: false, pending: true, title: 'WhiteEyePendingAfterClose' })
  })

  it('값이 아직 없는 지표는 이름을 알려 준다', async () => {
    vi.stubGlobal('fetch', fakeProm({ [PROM_QUERIES.budget]: [], [PROM_QUERIES.kafkaLag]: [] }))
    const { missing } = await readPrometheusOps()
    expect(missing).toEqual(['신선도 오류 예산(재생 30분 전)', 'Kafka lag(kafka-exporter)'])
  })

  it('화면: 연결되면 「Prometheus 실제 값」, 끊기면 시연 값과 이유를 보여 준다', async () => {
    vi.stubGlobal('fetch', fakeProm())
    render(<OpsPage />)
    expect(await screen.findByText(/Prometheus 실제 값/)).toBeTruthy()
    expect(screen.getByText('scorer 처리 지연이 300초를 넘음')).toBeTruthy()
    cleanup()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 502 })))
    render(<OpsPage />)
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Prometheus를 읽지 못해 시연 값이에요'))
  })
})
