// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DAYS } from '../src/data/sample'
import type { FlowControls } from '../src/features/flow/useLiveReplay'

// 3D · canvas는 jsdom에서 그릴 수 없어서 겉모양만 남긴다
const overview = vi.hoisted(() => ({ feed: null as unknown }))
vi.mock('../src/features/flow/FlowOverview', () => ({
  FlowOverview: ({ feed }: { feed: unknown }) => { overview.feed = feed; return null },
}))
vi.mock('../src/components/HourChart', () => ({ default: () => null }))

const { FlowPage } = await import('../src/features/flow/FlowPage')
const { default: ReviewDesk } = await import('../src/views/ReviewDesk')
const { resetFeedForTest } = await import('../src/features/live/dayFeed')

afterEach(() => { cleanup(); window.localStorage.clear() })

const day = DAYS[0]
const aiOnly = day.cases.find((entry) => entry.rule_hits.length === 0)!

function controls(over: Partial<FlowControls>): FlowControls {
  return {
    source: 'api', days: [day.key], processed: 10, note: null,
    day, minute: 1439, speed: 60, closed: false, running: true,
    alerts: [{ id: aiOnly.id, minute: aiOnly.candidate.minute, amount: aiOnly.candidate.usd, score: aiOnly.score, aiOnly: true }],
    acknowledgeAlert: vi.fn(), loadDay: vi.fn(), restart: vi.fn(), setSpeed: vi.fn(), setPlaying: vi.fn(),
    ...over,
  } as FlowControls
}

describe('BE 재생 마감 전 경보 (멈춤 경고를 켠 경우)', () => {
  beforeEach(() => window.localStorage.setItem('whiteeye.alertPause', 'on'))

  it('오늘 검토에서 열기를 끄고 안내만 보여 준다(다른 거래가 열리지 않게)', () => {
    const onOpenReview = vi.fn()
    render(<FlowPage onOpenReview={onOpenReview} controls={controls({})} />)
    const button = screen.getByRole('button', { name: '오늘 검토에서 열기' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    fireEvent.click(button)
    expect(onOpenReview).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog').textContent).toContain('마감 뒤 오늘 검토에서 검토할 수 있어요')
  })

  it('마감 뒤에는 오늘 검토에서 열 수 있다', () => {
    const onOpenReview = vi.fn()
    render(<FlowPage onOpenReview={onOpenReview} controls={controls({ closed: true, running: false })} />)
    fireEvent.click(screen.getByRole('button', { name: '오늘 검토에서 열기' }))
    expect(onOpenReview).toHaveBeenCalledWith(day.key, aiOnly.id)
  })

  it('같은 경보에는 일시정지를 한 번만 보낸다(조작 함수가 렌더마다 바뀌어도)', () => {
    const first = vi.fn()
    const { rerender } = render(<FlowPage onOpenReview={vi.fn()} controls={controls({ setPlaying: first })} />)
    const later = vi.fn()
    for (let i = 0; i < 5; i += 1) {
      rerender(<FlowPage onOpenReview={vi.fn()} controls={controls({ setPlaying: later, note: `실패 ${i}` })} />)
    }
    expect(first).toHaveBeenCalledTimes(1)
    expect(first).toHaveBeenCalledWith(false)
    expect(later).not.toHaveBeenCalled()
  })
})

describe('기본: 재생을 멈추지 않는 알림 칸', () => {
  it('경보가 와도 일시정지를 보내지 않고, 오른쪽 아래 알림 칸에 쌓는다', () => {
    const setPlaying = vi.fn()
    render(<FlowPage onOpenReview={vi.fn()} controls={controls({ setPlaying })} />)
    expect(setPlaying).not.toHaveBeenCalled()
    expect(screen.queryByRole('alertdialog')).toBeNull()
    const stack = screen.getByRole('complementary', { name: '새 검토 경보' })
    expect(stack.textContent).toContain('새 검토 경보 1건')
    expect(stack.textContent).toContain('재생은 계속돼요')
    expect(screen.getAllByRole('article')).toHaveLength(1)
  })

  it('마감 전에는 알림 칸의 「검토」도 꺼져 있고, 마감 뒤에는 오늘 검토로 연다', () => {
    const onOpenReview = vi.fn()
    const { rerender } = render(<FlowPage onOpenReview={onOpenReview} controls={controls({})} />)
    expect((screen.getByRole('button', { name: '마감 뒤 검토' }) as HTMLButtonElement).disabled).toBe(true)
    rerender(<FlowPage onOpenReview={onOpenReview} controls={controls({ closed: true, running: false })} />)
    fireEvent.click(screen.getByRole('button', { name: '검토' }))
    expect(onOpenReview).toHaveBeenCalledWith(day.key, aiOnly.id)
  })

  it('마감 전에 목록 밖으로 밀린 거래의 「거래 상세」는 경보를 지우지 않고 안내한다', () => {
    const acknowledgeAlert = vi.fn()
    const onOpenReview = vi.fn()
    const without = { ...day, cases: day.cases.filter((entry) => entry.id !== aiOnly.id) }
    const { rerender } = render(<FlowPage onOpenReview={onOpenReview} controls={controls({ day: without, acknowledgeAlert })} />)
    fireEvent.click(screen.getByRole('button', { name: '거래 상세' }))
    expect(acknowledgeAlert).not.toHaveBeenCalled()
    expect(onOpenReview).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
    const stack = () => screen.getByRole('complementary', { name: '새 검토 경보' })
    expect(stack().textContent).toContain('지금은 잠정 상위 50건 밖이에요. 마감 뒤 확인해 주세요')
    expect(stack().textContent).toContain('새 검토 경보 1건')
    // 다시 상위 50건에 들어오면 안내는 사라지고 상세가 열린다
    rerender(<FlowPage onOpenReview={onOpenReview} controls={controls({ acknowledgeAlert })} />)
    expect(stack().textContent).not.toContain('밖이에요')
    fireEvent.click(screen.getByRole('button', { name: '거래 상세' }))
    expect(acknowledgeAlert).toHaveBeenCalledWith(aiOnly.id)
  })

  it('「최근 경보」의 목록 밖 거래도 마감 전에 누르면 안내한다', () => {
    const entry = day.outOfListRules[0]
    render(<FlowPage onOpenReview={vi.fn()} controls={controls({ alerts: [], day: { ...day, cases: [], outOfListRules: [entry] } })} />)
    const feed = overview.feed as React.ReactElement
    render(feed)
    fireEvent.click(screen.getAllByRole('button', { name: `${entry.txn.from} → ${entry.txn.to}` })[0])
    expect(screen.getByRole('status').textContent).toContain('지금은 잠정 상위 50건 밖이에요')
  })

  it('보이는 시간이 지나면 알림 칸은 사라지고 건수는 머리줄에 남는다', () => {
    vi.useFakeTimers()
    try {
      render(<FlowPage onOpenReview={vi.fn()} controls={controls({})} />)
      expect(screen.getAllByRole('article')).toHaveLength(1)
      act(() => { vi.advanceTimersByTime(6100) })
      expect(screen.queryAllByRole('article')).toHaveLength(0)
      expect(screen.queryByRole('complementary', { name: '새 검토 경보' })).toBeNull()
      expect(screen.getByRole('button', { name: '경보함 · 확인 안 한 경보 1건' })).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('오늘 검토 — 요청한 거래가 목록에 없을 때', () => {
  it('첫 거래를 대신 고르지 않고 안내한다', () => {
    resetFeedForTest({ status: 'ready', source: 'sample', days: DAYS, note: null })
    render(<ReviewDesk dayKey={day.key} focusCase="없는-거래-55" onOpenReportReview={vi.fn()} />)
    expect(screen.getByRole('alert').textContent).toContain('요청한 거래(없는-거래-55)가 이 목록에 없어요')
    expect(screen.getByText('목록에서 거래를 고르세요.')).toBeTruthy()
  })
})

describe('청중 체험 재생 (공개 체험 서버에서 발표자 키 없이 재생)', () => {
  it('내 화면에서만 도는 재생이라고 알리고, 경보에서 오늘 검토로 보내지 않는다', () => {
    window.localStorage.setItem('whiteeye.alertPause', 'on')
    const onOpenReview = vi.fn()
    const backToServer = vi.fn()
    render(<FlowPage onOpenReview={onOpenReview} controls={controls({ source: 'sample', visitor: true, reviewDay: '2022-09-09', backToServer, closed: true, running: false })} />)
    expect(document.body.textContent).toContain('내 화면에서만 도는 체험 재생')
    const open = screen.getByRole('button', { name: '오늘 검토에서 열기' }) as HTMLButtonElement
    expect(open.disabled).toBe(true)
    expect(screen.getByRole('alertdialog').textContent).toContain('체험 재생 거래는 예시라')
    fireEvent.click(screen.getByRole('button', { name: '발표 화면 보기' }))
    expect(backToServer).toHaveBeenCalled()
    // 오늘 검토 시작은 서버 날짜로 연다
    fireEvent.click(screen.getByRole('button', { name: '오늘 검토 시작' }))
    expect(onOpenReview).toHaveBeenCalledWith('2022-09-09', null)
  })
})
