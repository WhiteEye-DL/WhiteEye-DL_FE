// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ResearchMetric, ResearchRun } from '../src/api'
import { dayOptions, kOptions, summaryRows } from '../src/features/live/researchSummary'
import { ResultsPage } from '../src/features/results/ResultsPage'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const run = (scenario: ResearchRun['scenario'], extra: Partial<ResearchRun> = {}): ResearchRun => ({
  run_id: `r-${scenario}`, bank_id: '070', scenario, model_id: 'E1-LightGBM', data_version: 'v1', training_scope: '', evaluation_scope: '',
  candidate_count: 99452, status: 'preliminary', created_at: '2026-12-12T13:18:38+09:00', ...extra,
})
const metric = (scenario: ResearchMetric['scenario'], extra: Partial<ResearchMetric> = {}): ResearchMetric => ({
  bank_id: '070', scenario, model_id: 'E1-LightGBM', day: 'all', k: 500, k_ratio: 0.0100551, n_candidates: 99452, n_positives: 133,
  n_reviewed: 1000, n_tp: 3, ap: 0.00159999, recall_at_k: 0.0225564, precision_at_k: 0.003, status: 'preliminary', run_id: `r-${scenario}`, ...extra,
})
const fakeBe = (runs: ResearchRun[] | null, metrics: ResearchMetric[]) => vi.fn(async (url: string) => {
  if (!runs) return new Response('', { status: 500 })
  return Response.json(url.includes('/research/runs') ? runs : metrics)
})

describe('모델별 결과 값', () => {
  it('받은 값을 자리수만 맞춰 보여 준다', () => {
    const [a] = summaryRows([run('A')], [metric('A')], 'all', 500)
    expect(a).toMatchObject({ model: 'E1-LightGBM', found: '3건', positives: '133건', recall: '2.26%', precision: '0.30%', ap: '0.0016', status: '예비' })
  })

  it('0은 0으로, null은 N/A로 구분한다', () => {
    const [a] = summaryRows([run('A')], [metric('A', { n_tp: 0, recall_at_k: 0, precision_at_k: null, ap: null })], 'all', 500)
    expect(a).toMatchObject({ found: '0건', recall: '0.00%', precision: 'N/A', ap: 'N/A' })
  })

  it('미실행 묶음은 값이 와도 N/A, 묶음이 없는 조건도 미실행 한 줄', () => {
    const rows = summaryRows([run('A', { status: 'not_run' })], [metric('A')], 'all', 500)
    expect(rows.map((r) => [r.scenario, r.found, r.status])).toEqual([
      ['A', 'N/A', '미실행'], ['B1', 'N/A', '미실행'], ['C-ref', 'N/A', '미실행'],
    ])
  })

  it('고른 날짜 · 조사량의 행이 없으면 「결과 없음」이고 다른 조건의 값을 빌려 쓰지 않는다', () => {
    const [a] = summaryRows([run('A')], [metric('A', { k: 100, n_tp: 9 }), metric('A', { day: '2022-09-07', n_tp: 8 })], 'all', 500)
    expect(a).toMatchObject({ found: 'N/A', status: '결과 없음' })
  })

  it('같은 조건의 모델은 run_id로 잇고 이름 순으로 둔다(성적 순이 아님)', () => {
    const gat = { run_id: 'r-gat', model_id: 'E3-GAT' }
    const rows = summaryRows([run('A', gat), run('A')], [metric('A', { ...gat, n_tp: 7 }), metric('A')], 'all', 500)
    expect(rows.slice(0, 2).map((r) => [r.model, r.found])).toEqual([['E1-LightGBM', '3건'], ['E3-GAT', '7건']])
  })

  it('고를 수 있는 날짜와 조사량은 파일에 있는 것만', () => {
    const rows = [metric('A', { k: 1000 }), metric('A', { k: 50, day: '2022-09-08' }), metric('A', { k: 1000, day: '2022-09-07' })]
    expect(kOptions(rows)).toEqual([50, 1000])
    expect(dayOptions(rows)).toEqual(['all', '2022-09-07', '2022-09-08'])
  })
})

describe('연구 결과 화면(S1)', () => {
  it('기본은 이틀 합계 · K=500이고, 조사량을 바꾸면 그 행을 보여 준다', async () => {
    vi.stubGlobal('fetch', fakeBe([run('A')], [metric('A'), metric('A', { k: 1000, n_tp: 9, n_reviewed: 2000 })]))
    render(<ResultsPage />)
    const table = await screen.findByRole('table', { name: '모델별 결과' })
    expect(within(table).getByRole('row', { name: /E1-LightGBM.*3건.*2\.26%.*예비/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: '1,000건' }))
    expect(within(table).getByRole('row', { name: /E1-LightGBM.*9건/ })).toBeTruthy()
  })

  it('결과 파일의 주의 문구와 데이터 버전 차이를 보여 주고 순위 문구는 쓰지 않는다', async () => {
    vi.stubGlobal('fetch', fakeBe([run('A', { notes: '무작위보다 나은지 확인되지 않음' }), run('B1', { data_version: 'v2' })], [metric('A'), metric('B1', { n_tp: 0 })]))
    render(<ResultsPage />)
    expect(await screen.findByText('무작위보다 나은지 확인되지 않음')).toBeTruthy()
    expect(screen.getByText(/데이터 버전이 달라서/)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/우수|개선됐|1위|최고/)
  })

  it('BE를 못 읽으면 숫자 없이 「확인 못 함」, 파일이 비었으면 「미실행」', async () => {
    vi.stubGlobal('fetch', fakeBe(null, []))
    render(<ResultsPage />)
    expect((await screen.findAllByText('확인 못 함')).length).toBe(3)
    expect(screen.getByText(/연구 결과 API를 읽지 못했어요/)).toBeTruthy()
    cleanup()
    vi.stubGlobal('fetch', fakeBe([], []))
    render(<ResultsPage />)
    expect(await screen.findByText(/연구 결과 파일이 아직 없어요/)).toBeTruthy()
    expect(screen.getAllByText('미실행').length).toBe(3)
    expect(screen.getByRole('table', { name: '모델별 결과' }).textContent).not.toMatch(/\d건|%/)
  })
})
