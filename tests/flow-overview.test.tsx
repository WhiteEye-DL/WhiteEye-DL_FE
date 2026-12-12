// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Row } from '../src/api'
import { DAYS } from '../src/data/sample'
import { FlowOverview } from '../src/features/flow/FlowOverview'
import { useFlowReplay } from '../src/features/flow/useFlowReplay'

afterEach(cleanup)

describe('레이더와 검토 대기열', () => {
  const [day] = DAYS
  const sorted = [...day.cases].sort((a, b) => a.candidate.minute - b.candidate.minute)

  it('재생 시각까지의 거래만 표시하고 선택한 거래의 행 ID를 전달한다', () => {
    const [visible, future] = sorted
    const onOpenCase = vi.fn()
    render(
      <FlowOverview
        replay={{ day: day.key, dayLabel: day.label, minute: visible.candidate.minute, playing: false, speed: 10, processed: 1000, cases: [visible, future], outOfListRules: [] }}
        onOpenCase={onOpenCase}
      />,
    )

    const lanes = screen.getByLabelText('처리한 거래와 검토 목록의 흐름')
    expect(within(lanes).queryAllByRole('button')).toHaveLength(1)
    fireEvent.click(within(lanes).getByRole('button'))
    expect(onOpenCase).toHaveBeenCalledWith(visible.id)
  })

  it('API 거래와 순위가 비어 있는 규칙 경보를 같은 화면에서 표시한다', () => {
    const row: Row = {
      tx_id: '100', timestamp: '2022-09-07T08:15:00', sender: 'A', receiver: 'B',
      amount_usd: 1234, payment_format: 'ACH', score: 2, rank: 1, criteria: [],
      cluster_id: null, rule_hits: [], review: null,
    }
    const future: Row = { ...row, tx_id: '102', timestamp: '2022-09-07T09:00:01' }
    const alert: Row = {
      ...row, tx_id: '101', score: null, rank: null,
      rule_hits: [{ rule_id: 'R-01', reason: '금액 기준 초과' }],
    }
    render(
      <FlowOverview
        replay={{ day: day.key, dayLabel: day.label, minute: 540, playing: false, speed: 10, processed: 1500, cases: [row, future], outOfListRules: [alert] }}
        onOpenCase={vi.fn()}
      />,
    )

    const lanes = screen.getByLabelText('처리한 거래와 검토 목록의 흐름')
    expect(within(lanes).getByRole('button', { name: '거래 100 오늘 검토 열기' })).toBeTruthy()
    expect(within(lanes).getByTitle('R-01')).toBeTruthy()
    expect(within(lanes).queryByRole('button', { name: '거래 102 오늘 검토 열기' })).toBeNull()
  })
})

describe('새 검토 경보', () => {
  it('재생 시각을 처음 넘어선 거래를 모으고 이전 거래의 경보는 초기화 때 올리지 않는다', () => {
    vi.useFakeTimers()
    try {
      const { result, unmount } = renderHook(() => useFlowReplay())
      const day = result.current.day
      // 경보는 검토 목록 안 거래만 센다(목록 밖 규칙 경보는 오늘 검토 보조 탭에서 본다)
      const events = day.cases.map((entry) => ({ id: entry.id, minute: entry.candidate.minute }))
      const firstMinute = Math.min(...events.filter((entry) => entry.minute > 0).map((entry) => entry.minute))
      const expected = events.filter((entry) => entry.minute === firstMinute).map((entry) => entry.id).sort()
      expect(result.current.alerts).toEqual([])
      act(() => result.current.restart(firstMinute - 1))
      act(() => result.current.setPlaying(true))
      act(() => { vi.advanceTimersByTime(100) })
      expect(result.current.alerts.map((entry) => entry.id).sort()).toEqual(expected)
      act(() => result.current.acknowledgeAlert(expected[0]))
      expect(result.current.alerts.map((entry) => entry.id)).not.toContain(expected[0])
      // 경보함 기록(alertLog)은 확인해도 남고, 처음부터 다시 틀면 비운다
      expect(result.current.alertLog.map((entry) => entry.id).sort()).toEqual(expected)
      act(() => result.current.restart(firstMinute))
      expect(result.current.alerts).toEqual([])
      expect(result.current.alertLog).toEqual([])
      act(() => result.current.setPlaying(true))
      act(() => { vi.advanceTimersByTime(100) })
      expect(result.current.alerts.some((entry) => expected.includes(entry.id))).toBe(false)
      unmount()
    } finally {
      vi.useRealTimers()
    }
  })
})
