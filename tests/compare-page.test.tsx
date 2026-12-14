// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ComparePage } from '../src/features/compare/ComparePage'
import { CASE_TXNS, VIEW_BANK, visibleTo } from '../src/features/compare/sampleCase'

afterEach(cleanup)

describe('같은 사례 비교(S2) 시안', () => {
  const hiddenCount = CASE_TXNS.filter((t) => !visibleTo(VIEW_BANK, t)).length

  it('070 시야에서는 안 보이는 거래의 금액 · 계좌를 숨기고, 전체 참고로 바꾸면 드러낸다', () => {
    render(<ComparePage />)
    const steps = () => screen.getByRole('heading', { name: /거래 순서/ }).parentElement!
    expect(within(steps()).getAllByText('보이지 않는 거래')).toHaveLength(hiddenCount)
    expect(screen.getByText(`보이는 거래 ${CASE_TXNS.length - hiddenCount}건 · 안 보이는 거래 ${hiddenCount}건`)).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: /전체 참고/ }))
    expect(within(steps()).queryAllByText('보이지 않는 거래')).toHaveLength(0)
    expect(screen.getByText(`거래 ${CASE_TXNS.length}건 모두`)).toBeTruthy()
  })

  it('A · B 순위는 실험 전이라 미실행으로 두고 C-ref 순위만 보여 준다', () => {
    render(<ComparePage />)
    const table = screen.getByRole('table')
    expect(within(table).getAllByText('미실행')).toHaveLength(2)
    expect(within(table).getByText('1,279위')).toBeTruthy()
  })

  it('070 시야의 판단 불가는 규칙 ⑤뿐이고 ③은 아님이다 (BE 계산값과 같게)', () => {
    render(<ComparePage />)
    const line = screen.getByText(/규칙 ⑤ 여러 곳에서 모임/)
    expect(line.textContent).toMatch(/⑤[^③]*「판단 불가」/)
    expect(line.textContent).toMatch(/③[^⑤]*「아님」/)
  })

  it('070은 보내거나 받은 거래만 본다', () => {
    expect(visibleTo('70', { id: 'a', minute: 0, from: '70:X', to: '9:Y', usd: 1, format: 'ACH' })).toBe(true)
    expect(visibleTo('70', { id: 'b', minute: 0, from: '9:Y', to: '8:Z', usd: 1, format: 'ACH' })).toBe(false)
  })
})
