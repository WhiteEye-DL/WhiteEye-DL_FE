// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ResearchCaseRow, ResearchMetric, ResearchRun } from '../src/api'
import { ComparePage } from '../src/features/compare/ComparePage'
import { dayCandidates, rankCells } from '../src/features/live/research'

vi.mock('../src/features/flow/FlowGraph3D', () => ({ FlowGraph3D: () => null }))

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const run = (scenario: ResearchRun['scenario'], status: ResearchRun['status'], data_version = 'v1'): ResearchRun => ({
  run_id: `r-${scenario}`, bank_id: '001', scenario, model_id: 'E1-LightGBM', data_version, training_scope: '', evaluation_scope: '',
  candidate_count: null, status, created_at: '2026-12-12T00:00:00+09:00',
})
const row = (scenario: ResearchCaseRow['scenario'], status: ResearchCaseRow['status'], rank: number | null, extra: Partial<ResearchCaseRow> = {}): ResearchCaseRow => ({
  bank_id: '001', tx_id: 3444538, day: '2022-09-09', scenario, model_id: 'E1-LightGBM', rank_in_bank: rank,
  score: null, in_top_k: rank === null ? null : rank <= 500, k: 500, status, run_id: `r-${scenario}`, ...extra,
})

const metric = (day: string, n_candidates: number | null): ResearchMetric => ({
  bank_id: '001', scenario: 'A', model_id: 'E1-LightGBM', day, k: 500, k_ratio: null, n_candidates, n_positives: null, n_reviewed: null, n_tp: null, ap: null,
  recall_at_k: null, precision_at_k: null, status: 'preliminary', run_id: 'r-A',
})
/** 경로마다 정해 둔 답을 주는 가짜 BE */
const fakeBe = (runs: ResearchRun[], rows: ResearchCaseRow[], metrics: ResearchMetric[] | null) => vi.fn(async (url: string) => {
  if (url.includes('/research/runs')) return Response.json(runs)
  if (url.includes('/research/metrics')) return metrics ? Response.json(metrics) : new Response('', { status: 500 })
  return Response.json(rows)
})

describe('연구 결과 순위 칸', () => {
  it('받은 값을 그대로: 예비는 「예비」, 미실행은 N/A, C-ref는 전체 순위를 따로', () => {
    const [a, b1, cref] = rankCells(
      [row('A', 'preliminary', 812), row('B1', 'not_run', null), row('C-ref', 'reference', 640, { rank_global: 1279 })],
      [run('A', 'preliminary'), run('B1', 'not_run'), run('C-ref', 'reference')],
    )
    expect(a).toMatchObject({ scenario: 'A', rank: '812위', status: '예비', inTopK: false, model: 'E1-LightGBM' })
    expect(b1).toMatchObject({ scenario: 'B1', rank: 'N/A', status: '미실행', inTopK: null })
    expect(cref).toMatchObject({ scenario: 'C-ref', rank: '640위', global: '1,279위', status: '참고' })
  })

  it('묶음은 있는데 이 거래 행이 없으면 「결과 없음」, 묶음도 없으면 「미실행」', () => {
    const [a, b1, cref] = rankCells([], [run('A', 'preliminary')])
    expect(a).toMatchObject({ rank: 'N/A', status: '결과 없음' })
    expect(b1).toMatchObject({ rank: 'N/A', status: '미실행', model: null })
    expect(cref).toMatchObject({ rank: 'N/A', status: '미실행', model: null })
  })

  it('한 조건에 모델이 여러 개면 run_id로 이어 모델마다 한 줄씩(앞의 미실행 행에 가리지 않음)', () => {
    const gat = { run_id: 'r-A-gat', model_id: 'E3-GAT' }
    const cells = rankCells(
      [row('A', 'not_run', null, gat), row('A', 'preliminary', 812), row('B1', 'preliminary', 300)],
      [{ ...run('A', 'not_run'), ...gat }, run('A', 'preliminary'), run('B1', 'preliminary')],
    )
    expect(cells.map((c) => [c.scenario, c.model, c.rank, c.status])).toEqual([
      ['A', 'E1-LightGBM', '812위', '예비'],
      ['A', 'E3-GAT', 'N/A', '미실행'],
      ['B1', 'E1-LightGBM', '300위', '예비'],
      ['C-ref', null, 'N/A', '미실행'],
    ])
  })

  it('후보 수는 그날 metrics 값만 쓴다(이틀 합계 · 서로 다른 값은 쓰지 않음)', () => {
    expect(dayCandidates([metric('2022-09-07', 49726), metric('all', 99452), metric('2022-09-08', 49700)], '2022-09-07')).toBe(49726)
    expect(dayCandidates([metric('all', 99452)], '2022-09-07')).toBeNull()
    expect(dayCandidates([metric('2022-09-07', 1), metric('2022-09-07', 2)], '2022-09-07')).toBeNull()
  })

  it('화면: API 값이면 모델 이름과 001 후보 수를 보여 준다', async () => {
    vi.stubGlobal('fetch', fakeBe([run('A', 'preliminary', 'v1'), run('B1', 'preliminary', 'v2')],
      [row('A', 'preliminary', 812)], [metric('2022-09-09', 11384), metric('all', 15158)]))
    render(<ComparePage />)
    expect(await screen.findByText('812위')).toBeTruthy()
    expect(screen.getByText('001 관여 후보 11,384건 중')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/15,158/)
    expect(screen.getByRole('row', { name: /E1-LightGBM.*A · 은행 시야 모델.*812위/ })).toBeTruthy()
    expect(screen.getByText(/연구 결과 2묶음 · 예비/)).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('데이터 버전이 달라서')
    expect(document.body.textContent).not.toMatch(/낫|우수|개선됐/)
  })

  it('화면: 후보 수를 못 읽어도 순위는 보여 주고 전체 거래 수를 대신 쓰지 않는다', async () => {
    vi.stubGlobal('fetch', fakeBe([run('A', 'preliminary')], [row('A', 'preliminary', 812)], null))
    render(<ComparePage />)
    expect(await screen.findByText('812위')).toBeTruthy()
    expect(screen.getByText('001 관여 후보 중')).toBeTruthy()
  })

  it('화면: 결과 파일이 없으면 「미실행」, BE를 못 읽으면 「확인 못 함」', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json([])))
    render(<ComparePage />)
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('연구 결과 파일이 아직 없어요'))
    expect(screen.getAllByText('시연 값')).toHaveLength(4)
    cleanup()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 502 })))
    render(<ComparePage />)
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('연구 결과 API를 읽지 못했어요'))
  })

  it('화면: 메인 실험 묶음이 시드별로 있으면 시드 42를 먼저, 시드를 바꾸면 그 순위로', async () => {
    const pooled = (model: string, key: string, seed: number): ResearchRun => ({
      ...run('pooled', 'final'), run_id: `p-${key}-s${seed}`, model_id: model, seeds: [seed] })
    const runs = [42, 43].flatMap((s) => [pooled('GINe+GAN (Ours)', 'gg', s), pooled('LightGBM', 'lgb', s)])
    const rank: Record<string, number> = { 'p-gg-s42': 1, 'p-gg-s43': 1, 'p-lgb-s42': 13, 'p-lgb-s43': 14 }
    const rows = runs.map((r) => row('pooled', 'final', rank[r.run_id], { run_id: r.run_id, model_id: r.model_id }))
    vi.stubGlobal('fetch', fakeBe(runs, rows, [metric('2022-09-09', 11384)]))
    render(<ComparePage />)
    expect(await screen.findByText('13위')).toBeTruthy()
    expect(screen.queryByText('14위')).toBeNull()
    expect(screen.queryByText(/미실행/)).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: '43' }))
    expect(screen.getByText('14위')).toBeTruthy()
    expect(screen.queryByText('13위')).toBeNull()
  })
})
