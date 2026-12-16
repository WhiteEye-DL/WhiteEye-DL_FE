// @vitest-environment jsdom

import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DAYS } from '../src/data/sample'
import { PROM_QUERIES, readPrometheusOps, toDelayBuckets, toOpsAlerts } from '../src/features/live/liveOps'
import { OpsPage } from '../src/features/ops/OpsPage'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const vec = (value: number, metric: Record<string, string> = {}) => ({ metric, value: [0, String(value)] })
const series = (...values: number[]) => ({ values })
/** 5초 간격으로, 마지막 값이 조회 끝 시각에 오게 놓는다 */
const toSeries = ({ values }: { values: number[] }, end: number) =>
  [{ metric: {}, values: values.map((v, i) => [end - (values.length - 1 - i) * 5, String(v)]) }]

/** PromQL 식마다 정해 둔 답을 돌려주는 가짜 Prometheus */
function fakeProm(overrides: Partial<Record<string, unknown>> = {}, be?: (path: string) => unknown) {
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
    if (url.pathname.startsWith('/api/')) {
      return be ? Response.json(be(url.pathname)) : new Response('', { status: 503 }) // 기본은 BE가 꺼져 있다고 둠
    }
    if (url.pathname.endsWith('/api/v1/alerts')) {
      return Response.json({ status: 'success', data: { alerts: [
        { labels: { alertname: 'WhiteEyeScorerLag' }, annotations: { summary: 'scorer 처리 지연이 300초를 넘음' }, state: 'firing', activeAt: '2026-12-12T12:30:00Z' },
      ] } })
    }
    const query = url.searchParams.get('query') ?? ''
    const answer = answers[query] ?? (url.pathname.endsWith('query_range') ? series(15, 12) : [])
    const result = Array.isArray(answer) ? answer : toSeries(answer as { values: number[] }, Number(url.searchParams.get('end')))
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
    expect(missing).toEqual(['신선도 오류 예산 — 재생을 30분쯤 돌려야 계산돼요', 'Kafka lag — 대기열 수집기(kafka-exporter)가 응답하지 않아요'])
  })

  it('화면: 연결되면 「Prometheus 실제 값」, 끊기면 시연 값과 이유를 보여 준다', async () => {
    vi.stubGlobal('fetch', fakeProm())
    render(<OpsPage />)
    expect(await screen.findByText(/실제 측정값/)).toBeTruthy()
    expect(screen.getByText('scorer 처리 지연이 300초를 넘음')).toBeTruthy()
    cleanup()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 502 })))
    render(<OpsPage />)
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Prometheus를 읽지 못해 시연 값이에요'))
  })

  it('값이 없거나 NaN이면 정상 숫자로 바꾸지 않고 null로 두고, 빠진 지표로 알린다', async () => {
    vi.stubGlobal('fetch', fakeProm({
      [PROM_QUERIES.budget]: [vec(NaN)], [PROM_QUERIES.missing]: [], [PROM_QUERIES.duplicate]: [],
      [PROM_QUERIES.futureLeak]: [], [PROM_QUERIES.closeMismatch]: [],
      [PROM_QUERIES.reviewP95]: series(0.12, NaN), [PROM_QUERIES.throughput]: [], [PROM_QUERIES.transactionLag]: [],
      [PROM_QUERIES.kafkaLag]: [], [PROM_QUERIES.scorerP95]: [vec(NaN)], [PROM_QUERIES.delay]: [],
    }))
    const { snapshot, missing } = await readPrometheusOps()
    expect(snapshot).toMatchObject({
      freshnessBudget: null, scorerP95: null, alertLag: null,
      reconcile: { missing: null, duplicate: null, unexpected: null },
    })
    expect(snapshot.reviewP95.at(-1)).toBeNull()
    expect(snapshot.throughput.at(-1) ?? null).toBeNull()
    for (const name of ['신선도 오류 예산', '정합성', 'Kafka lag', '의견 저장 시간', '초당 거래', '점수 계산 시간', '처리 지연 분포']) {
      expect(missing.join(' · ')).toContain(name)
    }
  })

  it('마감 전이라 마감 불일치 값만 없으면 미래 근거로 센다', async () => {
    vi.stubGlobal('fetch', fakeProm({ [PROM_QUERIES.futureLeak]: [vec(2)], [PROM_QUERIES.closeMismatch]: [] }))
    expect((await readPrometheusOps()).snapshot.reconcile.unexpected).toBe(2)
  })

  it('중간에 끊긴 시계열은 옛 값을 최신으로 쓰지 않는다', async () => {
    const stale = [{ metric: {}, values: [[Date.now() / 1000 - 100, '400']] }]
    vi.stubGlobal('fetch', fakeProm({ [PROM_QUERIES.throughput]: stale }))
    expect((await readPrometheusOps()).snapshot.throughput.at(-1)).toBeNull()
  })

  it('누락 · 중복은 audit이 꺼졌을 때 0으로 채우지 않는 식으로 묻는다', () => {
    for (const key of ['missing', 'duplicate', 'futureLeak', 'closeMismatch'] as const) {
      expect(PROM_QUERIES[key]).not.toContain('vector(0)')
    }
  })

  const card = (title: string) => screen.getByText(title, { selector: 'dt' }).parentElement!.textContent!

  it('화면: 값이 없으면 「—」, BE 날짜를 못 읽으면 시연 날짜 대신 「—」', async () => {
    vi.stubGlobal('fetch', fakeProm({
      [PROM_QUERIES.budget]: [], [PROM_QUERIES.missing]: [], [PROM_QUERIES.duplicate]: [],
      [PROM_QUERIES.reviewP95]: series(NaN, NaN), [PROM_QUERIES.scorerP95]: [],
    }))
    render(<OpsPage />)
    await screen.findByText(/실제 측정값/)
    expect(card('신선도 오류 예산 남음 · SLO')).toContain('—')
    expect(card('신선도 오류 예산 남음 · SLO')).not.toContain('100')
    expect(card('정합성')).toContain('누락 — · 중복 — · 예상 밖 0')
    expect(card('정합성')).toMatch(/^정합성—/)
    expect(card('의견 저장 시간')).toMatch(/^의견 저장 시간—/)
    const band = screen.getByRole('heading', { name: '파이프라인' }).closest('section')!.textContent!
    expect(band).toContain('거래 원본—')
    expect(band).toMatch(/기록audit—/)
    expect(band).not.toContain(DAYS[0].label)
    expect(band).not.toMatch(/0ms|0\.00초/)
    expect(screen.getAllByRole('status')[0].textContent).toContain('재생 날짜 · 마감 상태 — 서버에서 못 읽었어요')
  })

  it('화면: BE를 읽으면 실제 날짜와 의견 수를 보여 준다', async () => {
    vi.stubGlobal('fetch', fakeProm({}, (path) => (path.endsWith('/reviews') ? [{}, {}] : { day: '2022-09-07', closed: true })))
    render(<OpsPage />)
    expect(await screen.findByText('2022-09-07')).toBeTruthy()
    expect(screen.getByText('2건')).toBeTruthy()
  })

  it('의견 조회가 실패해도 서버가 준 현재 마감 상태를 표시한다', async () => {
    vi.stubGlobal('fetch', fakeProm({}, (path) => {
      if (path.endsWith('/reviews')) throw new Error('의견 조회 실패')
      return { day: '2022-09-07', closed: false }
    }))
    render(<OpsPage />)
    expect(await screen.findByText('현재 재생 · 9월 7일 · 마감 전')).toBeTruthy()
    expect(screen.getByText(/의견 수 — 서버에서 못 읽었어요/)).toBeTruthy()
  })

  it('한 번 읽은 뒤 조회가 실패하면 시연 값으로 바꾸지 않고 마지막 실제 값 + 「갱신 실패」', async () => {
    vi.useFakeTimers()
    try {
      vi.stubGlobal('fetch', fakeProm())
      render(<OpsPage />)
      await act(async () => { await vi.advanceTimersByTimeAsync(100) })
      expect(card('신선도 오류 예산 남음 · SLO')).toContain('87')
      vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 502 })))
      await act(async () => { await vi.advanceTimersByTimeAsync(5_100) })
      expect(card('신선도 오류 예산 남음 · SLO')).toContain('87')
      expect(screen.getAllByRole('status')[0].textContent).toContain('갱신 실패')
      expect(screen.queryByText('목록 밖 규칙 경보 미검토')).toBeNull()   // 시연 경보가 뜨지 않음
    } finally {
      vi.useRealTimers()
    }
  })

  it('응답 없이 멈춘 요청은 다음 갱신 전에 끊는다', async () => {
    const signals: (AbortSignal | null | undefined)[] = []
    const answer = fakeProm()
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => { signals.push(init?.signal); return answer(url) }))
    await readPrometheusOps(AbortSignal.timeout(1000))
    expect(signals.length).toBe(12)
    expect(signals.every(Boolean)).toBe(true)
  })
})
