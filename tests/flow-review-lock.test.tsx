// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DAYS } from '../src/data/sample'
import type { FlowControls } from '../src/features/flow/useLiveReplay'

// 3D · canvas는 jsdom에서 그릴 수 없어서 겉모양만 남긴다
vi.mock('../src/features/flow/FlowOverview', () => ({ FlowOverview: () => null }))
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

describe('BE 재생 마감 전 경보', () => {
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

describe('오늘 검토 — 요청한 거래가 목록에 없을 때', () => {
  it('첫 거래를 대신 고르지 않고 안내한다', () => {
    resetFeedForTest({ status: 'ready', source: 'sample', days: DAYS, note: null })
    render(<ReviewDesk dayKey={day.key} focusCase="없는-거래-55" onOpenReportReview={vi.fn()} />)
    expect(screen.getByRole('alert').textContent).toContain('요청한 거래(없는-거래-55)가 이 목록에 없어요')
    expect(screen.getByText('왼쪽 목록에서 거래를 고르세요.')).toBeTruthy()
  })
})
