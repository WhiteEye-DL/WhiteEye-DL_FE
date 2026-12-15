import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { DAYS, money, usd } from '../src/data/sample'

const [replayDay] = DAYS

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() })
  window.location.hash = '#/flow'
})

afterEach(cleanup)

describe('거래 흐름에서 오늘 검토로 이동', () => {
  it('같은 case_id를 가진 별도 거래 중 레이더에서 누른 행을 연다', async () => {
    const selected = replayDay.cases.find((entry) => entry.id === 'W2')!
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: selected.name + ' 오늘 검토 열기' }))
    const preview = await screen.findByRole('dialog')
    expect(within(preview).getByRole('heading', { name: usd(selected.candidate.usd) })).toBeTruthy()
    fireEvent.click(within(preview).getByRole('button', { name: '오늘 검토에서 열기' }))

    const list = await screen.findByRole('listbox', { name: '거래 목록' })
    const row = within(list).getByRole('option', { selected: true })
    expect(within(row).getByText(money(selected.candidate.usd), { exact: true })).toBeTruthy()
  })

  it('목록 밖 규칙 경보를 선택하면 보조 탭에서 그 거래를 연다', async () => {
    const alert = replayDay.outOfListRules.filter((entry) => entry.minute <= 9 * 60)
      .sort((a, b) => b.minute - a.minute)[0]
    const reason = alert.rule_hits.map((rule) => rule.reason_text).join(' · ')
    render(<App />)

    const recent = screen.getByRole('table', { name: '최근 경보' })
    const row = within(recent).getAllByRole('row').find((entry) =>
      within(entry).queryByText(money(alert.txn.usd), { exact: true }) && entry.textContent?.includes(reason),
    )!
    fireEvent.click(within(row).getByRole('button'))

    await screen.findByRole('tab', { name: /목록 밖 규칙 경보/, selected: true })
    const list = screen.getByRole('listbox', { name: '거래 목록' })
    const selected = within(list).getByRole('option', { selected: true })
    expect(within(selected).getByText(money(alert.txn.usd), { exact: true })).toBeTruthy()
  })
})

describe('오늘 검토 의심 유형', () => {
  it('확인된 검토 기준에 해당하는 거래만 보여 준다', () => {
    window.location.hash = '#/today?day=' + replayDay.key
    render(<App />)
    const list = screen.getByRole('listbox', { name: '거래 목록' })
    const type = screen.getByRole('combobox', { name: '의심 유형' })
    fireEvent.change(type, { target: { value: '3' } })
    const matches = replayDay.cases.filter((entry) => entry.criteria.includes(3))
    expect(matches.length).toBeGreaterThan(0)
    expect(within(list).getAllByRole('option').map((row) => row.getAttribute('data-id')).sort())
      .toEqual(matches.map((entry) => entry.id).sort())
    fireEvent.change(type, { target: { value: '' } })
    expect(within(list).getAllByRole('option')).toHaveLength(replayDay.cases.length)
  })
})
