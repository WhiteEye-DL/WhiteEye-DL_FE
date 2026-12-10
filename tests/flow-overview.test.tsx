// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Row } from '../src/api'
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
        replay={{ day: day.key, dayLabel: day.label, minute: visible.candidate.minute, playing: false, speed: 10, processed: 1000, cases: [visible, future], outOfListRules: [] }}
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

  it('API 거래와 순위가 비어 있는 규칙 경보를 같은 화면에서 표시한다', () => {
    const row: Row = {
      tx_id: '100', timestamp: '2022-09-07T08:15:00', sender: 'A', receiver: 'B',
      amount_usd: 1234, payment_format: 'ACH', score: 2, rank: 1, criteria: [],
      cluster_id: null, rule_hits: [], review: null,
    }
    const alert: Row = {
      ...row, tx_id: '101', score: null, rank: null,
      rule_hits: [{ rule_id: 'R-01', reason: '금액 기준 초과' }],
    }
    render(
      <FlowOverview
        replay={{ day: day.key, dayLabel: day.label, minute: 540, playing: false, speed: 10, processed: 1500, cases: [row], outOfListRules: [alert] }}
        savedOpinions={0}
        onOpenCase={vi.fn()}
      />,
    )

    const lanes = screen.getByLabelText('처리한 거래와 검토 목록의 흐름')
    expect(within(lanes).getByRole('button', { name: '거래 100 오늘 검토 열기' })).toBeTruthy()
    expect(within(lanes).getByTitle('R-01')).toBeTruthy()
  })
})
