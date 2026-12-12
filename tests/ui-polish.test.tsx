import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { DAYS } from '../src/data/sample'

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() })
})

afterEach(cleanup)

describe('오늘 검토 날짜 탭', () => {
  it('거래를 열고 들어온 뒤 날짜를 바꾸면 주소도 그날 목록으로 바뀌고 「목록에 없어요」가 뜨지 않는다', async () => {
    const [first, second] = DAYS
    const entry = first.cases[0]
    window.location.hash = `#/today/${encodeURIComponent(entry.case_id)}?day=${first.key}&entry=${entry.id}`
    render(<App />)

    fireEvent.click(screen.getByRole('tab', { name: second.label }))

    expect(window.location.hash).toBe('#/today?day=' + second.key)
    await screen.findByRole('tab', { name: second.label, selected: true })
    expect(screen.queryByText(/요청한 거래\(.+\)가 이 목록에 없어요/)).toBeNull()
    const list = screen.getByRole('listbox', { name: '거래 목록' })
    expect(within(list).getByRole('option', { selected: true })).toBeTruthy()
  })

  it('화면 문구에 결정 번호(D-…)와 영어 필드 이름(rule_hits)을 쓰지 않는다', () => {
    window.location.hash = '#/today?day=' + DAYS[0].key
    render(<App />)
    const text = document.body.textContent ?? ''
    expect(text).not.toMatch(/D-[A-Z]\d/)
    expect(text).not.toContain('rule_hits')
  })
})

describe('심사·보고 초안 v1 버튼', () => {
  it('담당자 결정을 저장하기 전에는 잠겨 있고 이유를 보여 준다', () => {
    window.location.hash = '#/report'
    render(<App />)
    const create = screen.getByRole('button', { name: '보고서 초안 v1 생성' })
    expect((create as HTMLButtonElement).disabled).toBe(true)
    expect(create.getAttribute('aria-describedby')).toBe('report-create-hint')
    expect(document.getElementById('report-create-hint')?.textContent).toContain('담당자 결정')

    fireEvent.click(screen.getByRole('radio', { name: '추가 조사' }))
    fireEvent.change(screen.getByRole('textbox', { name: '담당자 판단 사유' }), { target: { value: '상대 계좌 확인 필요' } })
    fireEvent.click(screen.getByRole('button', { name: '담당자 결정 저장' }))
    return vi.waitFor(() => {
      expect((screen.getByRole('button', { name: '보고서 초안 v1 생성' }) as HTMLButtonElement).disabled).toBe(false)
    })
  })
})
