// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ResearchCaseRow, ResearchRun } from '../src/api'
import { ComparePage } from '../src/features/compare/ComparePage'
import { rankCells } from '../src/features/live/research'

vi.mock('../src/features/flow/FlowGraph3D', () => ({ FlowGraph3D: () => null }))

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const run = (scenario: ResearchRun['scenario'], status: ResearchRun['status']): ResearchRun => ({
  run_id: `r-${scenario}`, bank_id: '070', scenario, model_id: 'E1-LightGBM', training_scope: '', evaluation_scope: '',
  candidate_count: null, status, created_at: '2026-12-12T00:00:00+09:00',
})
const row = (scenario: ResearchCaseRow['scenario'], status: ResearchCaseRow['status'], rank: number | null, extra: Partial<ResearchCaseRow> = {}): ResearchCaseRow => ({
  bank_id: '070', tx_id: 3510079, day: '2022-09-07', scenario, model_id: 'E1-LightGBM', rank_in_bank: rank,
  score: null, in_top_k: rank === null ? null : rank <= 500, k: 500, status, run_id: `r-${scenario}`, ...extra,
})

describe('연구 결과 순위 칸', () => {
  it('받은 값을 그대로: 예비는 「예비」, 미실행은 N/A, C-ref는 전체 순위를 따로', () => {
    const cells = rankCells(
      [row('A', 'preliminary', 812), row('B1', 'not_run', null), row('C-ref', 'reference', 640, { rank_global: 1279 })],
      [run('A', 'preliminary'), run('B1', 'not_run'), run('C-ref', 'reference')],
    )
    expect(cells.A).toMatchObject({ rank: '812위', status: '예비', inTopK: false })
    expect(cells.B1).toMatchObject({ rank: 'N/A', status: '미실행', inTopK: null })
    expect(cells['C-ref']).toMatchObject({ rank: '640위', global: '1,279위', status: '참고' })
  })

  it('묶음은 있는데 이 거래 행이 없으면 「결과 없음」, 묶음도 없으면 「미실행」', () => {
    const cells = rankCells([], [run('A', 'preliminary')])
    expect(cells.A).toMatchObject({ rank: 'N/A', status: '결과 없음' })
    expect(cells['C-ref']).toMatchObject({ rank: 'N/A', status: '미실행' })
  })

  it('화면: API 값이면 그 값을, 결과 파일이 없으면 시연 값과 이유를', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(
      url.includes('/research/runs') ? [run('A', 'preliminary')] : [row('A', 'preliminary', 812)],
    )))
    render(<ComparePage />)
    expect(await screen.findByText('812위')).toBeTruthy()
    expect(screen.getByText(/연구 결과 묶음 A 예비/)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/낫|우수|개선됐/)
    cleanup()
    vi.stubGlobal('fetch', vi.fn(async () => Response.json([])))
    render(<ComparePage />)
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('연구 결과 파일이 아직 없어요'))
  })
})
