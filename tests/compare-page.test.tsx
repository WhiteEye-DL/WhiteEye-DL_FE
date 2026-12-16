// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ComparePage } from '../src/features/compare/ComparePage'
import { CASE_TXNS, VIEW_BANK, visibleTo } from '../src/features/compare/sampleCase'

afterEach(cleanup)

describe('같은 사례 비교(S2) 시안', () => {
  const hiddenCount = CASE_TXNS.filter((t) => !visibleTo(VIEW_BANK, t)).length

  it('001 시야에서는 안 보이는 거래의 금액 · 계좌를 숨기고, 전체 참고로 바꾸면 드러낸다', () => {
    render(<ComparePage />)
    const steps = () => screen.getByRole('heading', { name: /거래 순서/ }).parentElement!
    expect(within(steps()).getAllByText('보이지 않는 거래')).toHaveLength(hiddenCount)
    expect(screen.getByText(`보이는 거래 ${CASE_TXNS.length - hiddenCount}건 · 안 보이는 거래 ${hiddenCount}건`)).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: /전체 참고/ }))
    expect(within(steps()).queryAllByText('보이지 않는 거래')).toHaveLength(0)
    expect(screen.getByText(`거래 ${CASE_TXNS.length}건 모두`)).toBeTruthy()
  })

  it('연구 결과를 못 읽으면 네 모델의 시드 42 순위를 「시연 값」으로 보여 준다(001 후보 안 순위)', () => {
    render(<ComparePage />)
    const table = screen.getByRole('table')
    expect(within(table).getAllByText('시연 값')).toHaveLength(4)
    expect(within(table).getByRole('row', { name: /LightGBM.*13위/ })).toBeTruthy()
    expect(within(table).getByRole('row', { name: /GINe\+GAN \(Ours\).*1위/ })).toBeTruthy()
    expect(screen.getByText('001 관여 후보 11,384건 중')).toBeTruthy()
  })

  it('기준 거래는 9/9 001 1위이고, ③ · ⑤는 001 시야에서 판단 불가 (BE 거래 사실과 같게)', () => {
    render(<ComparePage />)
    expect(screen.getByText(/3444538|2022-09-09 13:12/)).toBeTruthy()
    const line = screen.getByText(/검토 기준 ⑤ 여러 계좌에서 모임/)
    expect(line.textContent).toMatch(/⑤[^「]*③[^「]*「판단 불가」/)
    expect(line.textContent).toMatch(/①[^.]*②[^.]*④[^.]*해당/)
    expect(screen.getByText(/10\.3시간 안에 3개 계좌로 7번/)).toBeTruthy()
  })

  it('001은 보내거나 받은 거래만 본다(계좌 앞자리는 0을 뺀 은행 번호)', () => {
    expect(VIEW_BANK).toBe('1')
    expect(visibleTo('1', { id: 'a', minute: 0, from: '1:X', to: '12:Y', usd: 1, format: 'ACH' })).toBe(true)
    expect(visibleTo('1', { id: 'b', minute: 0, from: '12:Y', to: '1669:Z', usd: 1, format: 'ACH' })).toBe(false)
  })
})
