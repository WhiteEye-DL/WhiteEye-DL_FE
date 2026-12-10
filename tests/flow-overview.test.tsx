// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DAYS } from '../src/data/sample'
import { FlowOverview } from '../src/features/flow/FlowOverview'

afterEach(cleanup)

describe('시선과 파이프라인', () => {
  const [day] = DAYS
  const sorted = [...day.cases].sort((a, b) => a.candidate.minute - b.candidate.minute)

  it('재생 시각까지의 거래만 표시하고 선택한 거래의 case_id를 전달한다', () => {
    const [visible, future] = sorted
    const onOpenCase = vi.fn()
    render(
      <FlowOverview
        replay={{ dayLabel: day.label, minute: visible.candidate.minute, playing: false, speed: 10, processed: 1000, cases: [visible, future], outOfListRules: [] }}
        savedOpinions={4}
        onOpenCase={onOpenCase}
      />,
    )

    const lanes = screen.getByLabelText('처리한 거래와 검토 목록의 흐름')
    expect(within(lanes).queryAllByRole('button')).toHaveLength(1)
    fireEvent.click(within(lanes).getByRole('button'))
    expect(onOpenCase).toHaveBeenCalledWith(visible.case_id)
    expect(screen.getByText('0건')).toBeTruthy()
    expect(screen.getByText('4건')).toBeTruthy()
  })
})
