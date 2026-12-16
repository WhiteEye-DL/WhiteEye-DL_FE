// @vitest-environment jsdom
// 운영 상태 「날짜별 마감 점검」 — 정합성 값을 거래 날짜별로 (BE #47 day 라벨)
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CLOSE_QUERIES, readCloseChecks } from '../src/features/live/liveOps'
import { CloseChecks, closeVerdict } from '../src/features/ops/CloseChecks'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const vec = (day: string, value: number) => ({ metric: { day }, value: [0, String(value)] })

function fakeProm(answers: Record<string, unknown[]>) {
  return vi.fn(async (input: string) => {
    const query = new URL(input, 'http://x').searchParams.get('query') ?? ''
    return Response.json({ status: 'success', data: { result: answers[query] ?? [] } })
  })
}

describe('readCloseChecks', () => {
  it('값마다 날짜로 묶고 날짜 순으로, 마감 전 날은 마감 목록 차이가 null', async () => {
    vi.stubGlobal('fetch', fakeProm({
      [CLOSE_QUERIES.missing]: [vec('2022-09-08', 0), vec('2022-09-07', 0)],
      [CLOSE_QUERIES.duplicate]: [vec('2022-09-07', 2), vec('2022-09-08', 0)],
      [CLOSE_QUERIES.nextDay]: [vec('2022-09-07', 0), vec('2022-09-08', 0)],
      [CLOSE_QUERIES.closeMismatch]: [vec('2022-09-07', 0)],
    }))
    expect(await readCloseChecks()).toEqual([
      { day: '2022-09-07', missing: 0, duplicate: 2, nextDay: 0, closeMismatch: 0 },
      { day: '2022-09-08', missing: 0, duplicate: 0, nextDay: 0, closeMismatch: null },
    ])
  })

  it('날짜 라벨이 없는 옛 시계열은 건너뛴다', async () => {
    vi.stubGlobal('fetch', fakeProm({ [CLOSE_QUERIES.missing]: [{ metric: {}, value: [0, '3'] }] }))
    expect(await readCloseChecks()).toEqual([])
  })

  it('PromQL은 날짜별로, 최근 14일 기록에서 읽는다', () => {
    for (const query of Object.values(CLOSE_QUERIES)) {
      expect(query).toMatch(/by \(day\)/)
      expect(query).toContain('{day!=""}[14d]')
    }
  })
})

describe('closeVerdict', () => {
  const row = { day: '2022-09-07', missing: 0, duplicate: 0, nextDay: 0, closeMismatch: 0 }
  it('모두 0이면 이상 없음, 하나라도 0보다 크면 확인 필요, 마감 결과가 없으면 마감 기록 없음', () => {
    expect(closeVerdict(row)).toBe('이상 없음')
    expect(closeVerdict({ ...row, nextDay: 1 })).toBe('확인 필요')
    expect(closeVerdict({ ...row, closeMismatch: null })).toBe('마감 기록 없음')
    expect(closeVerdict({ ...row, closeMismatch: null, missing: 4 })).toBe('확인 필요')
    expect(closeVerdict({ ...row, duplicate: null })).toBe('—')
  })
})

describe('CloseChecks 표', () => {
  it('날짜마다 한 줄, 재생 중인 날 표시, 0보다 큰 칸 강조', () => {
    render(<CloseChecks currentReplay={{ day: '2022-09-08', closed: false }} rows={[
      { day: '2022-09-07', missing: 0, duplicate: 0, nextDay: 0, closeMismatch: 3 },
      { day: '2022-09-08', missing: 0, duplicate: null, nextDay: 0, closeMismatch: null },
    ]} />)
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByRole('rowheader').textContent).toBe('9월 7일')
    expect(rows[0].querySelector('[data-bad]')?.textContent).toBe('3')
    expect(within(rows[0]).getByText('확인 필요')).toBeTruthy()
    expect(within(rows[1]).getByRole('rowheader').textContent).toContain('현재 재생 날짜')
    expect(within(rows[1]).getByText('마감 전')).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: '누락' }).getAttribute('title')).toContain('whiteeye_reconcile_missing')
  })

  it('같은 날짜를 다시 불러오면 지난 마감의 정상 판정을 현재 행에 쓰지 않는다', () => {
    const rows = [
      { day: '2022-09-07', missing: 0, duplicate: 0, nextDay: 0, closeMismatch: 0 },
      { day: '2022-09-08', missing: 0, duplicate: 0, nextDay: 0, closeMismatch: 0 },
    ]
    const { rerender } = render(<CloseChecks rows={rows} currentReplay={{ day: '2022-09-07', closed: false }} />)
    const current = screen.getByRole('row', { name: /9월 7일/ })
    expect(within(current).getByText('마감 전')).toBeTruthy()
    expect(within(current).getAllByText('—')).toHaveLength(4)
    expect(within(screen.getByRole('row', { name: /9월 8일/ })).getByText('이상 없음')).toBeTruthy()

    rerender(<CloseChecks rows={rows} currentReplay={{ day: '2022-09-07', closed: true }} />)
    expect(within(screen.getByRole('row', { name: /9월 7일/ })).getByText('이상 없음')).toBeTruthy()
  })

  it('Prometheus 기록이 없어도 현재 재생 상태를 표시한다', () => {
    render(<CloseChecks rows={null} currentReplay={{ day: '2022-09-07', closed: false }} />)
    expect(screen.getByRole('status').textContent).toBe('현재 재생 · 9월 7일 · 마감 전')
  })

  it('못 읽었을 때와 재생한 날이 없을 때를 나눠 안내한다', () => {
    const { rerender } = render(<CloseChecks rows={null} currentReplay={null} />)
    expect(screen.getByText(/못 읽었어요/)).toBeTruthy()
    rerender(<CloseChecks rows={[]} currentReplay={null} />)
    expect(screen.getByText(/아직 재생한 날이 없어요/)).toBeTruthy()
  })
})
