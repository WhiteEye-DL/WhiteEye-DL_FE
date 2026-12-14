// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DAYS } from '../src/data/sample'
import type { FlowControls } from '../src/features/flow/useLiveReplay'

// 3D · canvas는 jsdom에서 그릴 수 없어서 겉모양만 남긴다
const overview = vi.hoisted(() => ({ feed: null as unknown }))
vi.mock('../src/features/flow/FlowOverview', () => ({
  FlowOverview: ({ feed }: { feed: unknown }) => { overview.feed = feed; return null },
}))
vi.mock('../src/components/HourChart', () => ({ default: () => null }))

const { FlowPage } = await import('../src/features/flow/FlowPage')

afterEach(() => { cleanup(); window.localStorage.clear() })

const day = DAYS[0]
const aiCase = day.cases.find((entry) => entry.rule_hits.length === 0)!
const ruleCase = day.cases.find((entry) => entry.rule_hits.length > 0)!
const toAlert = (entry: typeof aiCase) => ({
  id: entry.id, minute: entry.candidate.minute, amount: entry.candidate.usd, score: entry.score, aiOnly: entry.rule_hits.length === 0,
})
const both = [toAlert(aiCase), toAlert(ruleCase)]

function controls(over: Partial<FlowControls>): FlowControls {
  return {
    source: 'api', days: [day.key], processed: 10, note: null,
    day, minute: 1439, speed: 60, closed: false, running: true,
    alerts: both, alertLog: both,
    acknowledgeAlert: vi.fn(), loadDay: vi.fn(), restart: vi.fn(), setSpeed: vi.fn(), setPlaying: vi.fn(),
    ...over,
  } as FlowControls
}

const openInbox = () => fireEvent.click(screen.getByRole('button', { name: /새 검토 경보 \d+건/ }))
const drawer = () => screen.getByRole('dialog', { name: '경보함' })
const rows = () => within(drawer()).getAllByRole('listitem')

describe('경보함', () => {
  it('알림 칸 머리를 누르면 서랍이 열리고 포커스가 안으로 들어가며, 재생은 멈추지 않는다', () => {
    const setPlaying = vi.fn()
    render(<FlowPage onOpenReview={vi.fn()} controls={controls({ setPlaying })} />)
    openInbox()
    expect(rows()).toHaveLength(2)
    expect(document.activeElement).toBe(within(drawer()).getByRole('button', { name: '경보함 닫기' }))
    expect(setPlaying).not.toHaveBeenCalled()
    // 줄마다 시각 · 금액 · 점수 · 규칙 번호
    const ruleRow = rows().find((row) => row.textContent?.includes('규칙 적중'))!
    expect(ruleRow.textContent).toContain(ruleCase.rule_hits[0].rule_id)
    expect(ruleRow.textContent).toContain(ruleCase.score.toFixed(2))
  })

  it('종류로 거르고 위험 점수 순으로 정렬한다', () => {
    render(<FlowPage onOpenReview={vi.fn()} controls={controls({})} />)
    openInbox()
    fireEvent.click(within(drawer()).getByRole('radio', { name: /모의 규칙 미적중/ }))
    expect(rows()).toHaveLength(1)
    expect(rows()[0].textContent).toContain('모의 규칙 미적중')
    fireEvent.click(within(drawer()).getByRole('radio', { name: /규칙 적중/ }))
    expect(rows()).toHaveLength(1)
    expect(rows()[0].textContent).toContain('규칙 적중')
    fireEvent.click(within(drawer()).getByRole('radio', { name: /전체/ }))
    fireEvent.click(within(drawer()).getByRole('radio', { name: '위험 점수 순' }))
    const top = [aiCase, ruleCase].sort((a, b) => b.score - a.score)[0]
    expect(rows()[0].textContent).toContain(top.score.toFixed(2))
  })

  it('「거래 상세」는 거래 상세 창을 열고 경보를 확인 처리한다', () => {
    const acknowledgeAlert = vi.fn()
    render(<FlowPage onOpenReview={vi.fn()} controls={controls({ acknowledgeAlert })} />)
    openInbox()
    const row = rows().find((item) => item.textContent?.includes('모의 규칙 미적중'))!
    fireEvent.click(within(row).getByRole('button', { name: '거래 상세' }))
    expect(acknowledgeAlert).toHaveBeenCalledWith(aiCase.id)
    expect(screen.getAllByRole('dialog').some((dialog) => dialog.tagName === 'DIALOG')).toBe(true)
  })

  it('BE 재생 마감 전에는 「검토」가 잠겨 있고, 마감 뒤에는 오늘 검토로 연다', () => {
    const onOpenReview = vi.fn()
    const { rerender } = render(<FlowPage onOpenReview={onOpenReview} controls={controls({})} />)
    openInbox()
    const locked = within(drawer()).getAllByRole('button', { name: '마감 뒤 검토' })[0] as HTMLButtonElement
    expect(locked.disabled).toBe(true)
    expect(drawer().textContent).toContain('마감 뒤 오늘 검토에서 검토할 수 있어요')
    rerender(<FlowPage onOpenReview={onOpenReview} controls={controls({ closed: true, running: false, minute: 1440 })} />)
    fireEvent.click(within(rows()[0]).getByRole('button', { name: '검토' }))
    expect(onOpenReview).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog', { name: '경보함' })).toBeNull()
  })

  it('확인한 경보는 지우지 않고 흐리게 남긴다', () => {
    const acknowledgeAlert = vi.fn()
    const { rerender } = render(<FlowPage onOpenReview={vi.fn()} controls={controls({ alerts: [toAlert(ruleCase)], acknowledgeAlert })} />)
    openInbox()
    expect(rows()).toHaveLength(2)
    const acked = rows().find((row) => row.textContent?.includes('모의 규칙 미적중'))!
    expect(acked.dataset.acknowledged).toBe('true')
    expect(acked.textContent).toContain('확인함')
    // 모두 확인 = 기존 onClearAll(acknowledgeAlert())
    fireEvent.click(within(drawer()).getByRole('button', { name: '모두 확인' }))
    expect(acknowledgeAlert).toHaveBeenCalledWith()
    // 다 확인해도 알림 칸 머리는 남아 경보함을 다시 열 수 있다
    rerender(<FlowPage onOpenReview={vi.fn()} controls={controls({ alerts: [] })} />)
    expect(rows()).toHaveLength(2)
    expect(rows().every((row) => row.dataset.acknowledged === 'true')).toBe(true)
    expect((within(drawer()).getByRole('button', { name: '모두 확인' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('Esc와 바깥 누르기로 닫히고, 닫으면 연 버튼으로 포커스가 돌아간다', () => {
    vi.useFakeTimers()
    try {
      render(<FlowPage onOpenReview={vi.fn()} controls={controls({})} />)
      const opener = screen.getByRole('button', { name: /새 검토 경보 \d+건/ })
      fireEvent.click(opener)
      fireEvent.keyDown(document, { key: 'Escape' })
      expect(screen.queryByRole('dialog', { name: '경보함' })).toBeNull()
      act(() => { vi.advanceTimersByTime(10) })
      expect(document.activeElement).toBe(opener)
      // 알림 칸이 시간이 지나 사라졌으면 머리줄 버튼으로 돌아간다
      fireEvent.click(opener)
      act(() => { vi.advanceTimersByTime(7000) })
      fireEvent.keyDown(document, { key: 'Escape' })
      act(() => { vi.advanceTimersByTime(10) })
      const entrance = screen.getByRole('button', { name: /^경보함 · 확인 안 한 경보/ })
      expect(document.activeElement).toBe(entrance)
      fireEvent.click(entrance)
      fireEvent.click(screen.getByTestId('alert-inbox-backdrop'))
      expect(screen.queryByRole('dialog', { name: '경보함' })).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

})

describe('경보함 입구', () => {
  it('머리줄 「경보함 N」은 확인 안 한 건수를 보여 주고 누르면 열린다', () => {
    render(<FlowPage onOpenReview={vi.fn()} controls={controls({ alerts: [toAlert(ruleCase)] })} />)
    const button = screen.getByRole('button', { name: '경보함 · 확인 안 한 경보 1건' })
    fireEvent.click(button)
    expect(rows()).toHaveLength(2)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: '경보함' })).toBeNull()
  })

  it('경보가 없어도 머리줄 버튼은 있고, 열면 빈 안내가 나온다', () => {
    render(<FlowPage onOpenReview={vi.fn()} controls={controls({ alerts: [], alertLog: [] })} />)
    fireEvent.click(screen.getByRole('button', { name: '경보함 · 확인 안 한 경보 0건' }))
    expect(drawer().textContent).toContain('아직 들어온 경보가 없어요')
  })

  it('「최근 경보」 표 머리의 「전체 보기」로도 연다', () => {
    render(<FlowPage onOpenReview={vi.fn()} controls={controls({})} />)
    render(overview.feed as React.ReactElement)
    expect(screen.getByRole('heading', { name: '최근 경보' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '전체 보기 → 경보함' }))
    expect(rows()).toHaveLength(2)
  })
})

describe('경보함 모션', () => {
  it('움직임을 켜 둔 화면에서는 서랍이 빠져나간 뒤 닫힌다', () => {
    vi.useFakeTimers()
    const original = window.matchMedia
    window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
    try {
      render(<FlowPage onOpenReview={vi.fn()} controls={controls({})} />)
      fireEvent.click(screen.getByRole('button', { name: /^경보함 · 확인 안 한 경보/ }))
      fireEvent.keyDown(document, { key: 'Escape' })
      expect(drawer().closest('[data-closing]')?.getAttribute('data-closing')).toBe('true')
      act(() => { vi.advanceTimersByTime(250) })
      expect(screen.queryByRole('dialog', { name: '경보함' })).toBeNull()
    } finally {
      window.matchMedia = original
      vi.useRealTimers()
    }
  })
})

describe('마감 뒤', () => {
  it('알림 칸 머리가 마감 안내로 바뀐다', () => {
    render(<FlowPage onOpenReview={vi.fn()} controls={controls({ closed: true, running: false, minute: 1440 })} />)
    const stack = screen.getByRole('complementary', { name: '새 검토 경보' })
    expect(stack.textContent).toContain('마감됐어요 · 오늘 검토에서 확정 목록을 볼 수 있어요')
    expect(stack.textContent).not.toContain('재생은 계속돼요')
  })

  it('머리줄 「재생」 대신 「처음부터 다시」가 나오고, 누르면 0시부터 다시 튼다', () => {
    const restart = vi.fn()
    render(<FlowPage onOpenReview={vi.fn()} controls={controls({ closed: true, running: false, minute: 1440, restart })} />)
    expect(screen.queryByRole('button', { name: '재생' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '처음부터 다시' }))
    expect(restart).toHaveBeenCalledWith(0)
  })
})
