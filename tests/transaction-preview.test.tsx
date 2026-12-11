// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DAYS, hhmm, usd } from '../src/data/sample'
import { TransactionPreview } from '../src/features/flow/TransactionPreview'

afterEach(cleanup)

describe('거래 상세 3D 창', () => {
  const entry = DAYS[0].cases.find((item) => item.evidence.length > 0) ?? DAYS[0].cases[0]

  it('거래 순서를 누르면 그 이동의 시각 · 계좌 · 금액을 작은 상자로 보여 준다', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    render(<TransactionPreview entry={entry} onClose={vi.fn()} onOpenReview={vi.fn()} />)
    const dialog = screen.getByRole('dialog')
    const steps = within(dialog).getAllByRole('button', { pressed: false })
    const target = steps.find((button) => button.textContent?.includes(usd(entry.candidate.usd)))
    expect(target).toBeTruthy()
    fireEvent.click(target!)
    const box = within(dialog).getByRole('status')
    expect(within(box).getByText(/지금 보는 거래/)).toBeTruthy()
    expect(within(box).getByText(hhmm(entry.candidate.minute))).toBeTruthy()
    expect(within(box).getByText(entry.candidate.from)).toBeTruthy()
  })
})
