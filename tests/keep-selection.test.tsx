// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Row } from '../src/api'
import { amountIn } from '../src/data/sample'
import { refreshFeed, resetFeedForTest } from '../src/features/live/dayFeed'
import { resetLoadedReviewsForTest } from '../src/features/live/reviewSync'
import { ReportPage } from '../src/features/report/ReportPage'
import ReviewDesk from '../src/views/ReviewDesk'

const rowsOf = (day: string, base: number): Row[] => [1, 2, 3].map((rank) => ({
  tx_id: String(base + rank), timestamp: `${day}T10:0${rank}:00`, sender: `70:A${base + rank}`, receiver: `116:B${base + rank}`,
  amount_usd: 1000 * rank, payment_format: 'Cheque', score: 10 - rank, rank, rule_hits: [], criteria: [1], cluster_id: null, review: null,
}))
const queue = (day: string, base: number) => ({
  day, k: 500, model_run_id: 'm1', n_rule_hits: 0, n_rule_in_queue: 0, n_rule_outside: 1, n_clusters: 0, items: rowsOf(day, base),
})

let closed: Record<string, number>
let sendOutside: () => void
let posted: { tx_id: string; reason: string }[]

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {}
  closed = { '2022-09-08': 200 }
  posted = []
  const outsideReady = new Promise<void>((resolve) => { sendOutside = resolve })
  vi.stubGlobal('fetch', vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input)
    if (url.endsWith('/days')) return Response.json(['2022-09-07', '2022-09-08'])
    const day = url.match(/days\/([\d-]+)\//)?.[1]
    if (day && url.includes('/queue')) {
      return closed[day] ? Response.json(queue(day, closed[day])) : Response.json({ detail: '마감 전' }, { status: 409 })
    }
    if (day && url.includes('/rule-outside')) {
      await outsideReady
      return Response.json({ ...queue(day, closed[day]), items: [{ ...rowsOf(day, 900)[0], rank: 700 }] })
    }
    if (url.endsWith('/reviews') && init?.method === 'POST') {
      const body = JSON.parse(String(init.body))
      posted.push(body)
      return Response.json({ id: posted.length, created_at: '2026-12-14T00:00:00', by: null, ...body })
    }
    if (url.includes('/reviews')) return Response.json([])
    return Response.json({ detail: '없음' }, { status: 404 })
  }))
  resetFeedForTest()
  resetLoadedReviewsForTest()
})

afterEach(() => {
  cleanup()
  resetFeedForTest()
  vi.unstubAllGlobals()
})

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)) })
const picker = () => screen.getByRole('combobox', { name: '검토할 거래' }) as HTMLSelectElement

describe('오늘 검토: 목록을 다시 읽어도 고른 거래를 지킨다', () => {
  it('목록 밖 경보가 늦게 와도 3위 거래와 쓰던 사유가 그대로이고, 그 거래로 저장된다', async () => {
    render(<ReviewDesk dayKey="2022-09-08" focusCase={null} onOpenReportReview={() => {}} />)
    await waitFor(() => expect(document.querySelector('[data-id="203"]')).toBeTruthy())
    fireEvent.click(document.querySelector('[data-id="203"]')!)
    const reason = () => document.querySelector('.decide textarea') as HTMLTextAreaElement
    fireEvent.change(reason(), { target: { value: '3위 거래 사유' } })

    await act(async () => sendOutside())
    await settle()
    act(() => refreshFeed()) // 목록 객체가 통째로 새로 만들어지는 경우
    await settle()

    expect(document.querySelector('[data-id="203"]')!.getAttribute('aria-selected')).toBe('true')
    expect(reason().value).toBe('3위 거래 사유')
    fireEvent.click(document.querySelectorAll('.decide button')[1])
    fireEvent.keyDown(reason(), { key: 'Enter', ctrlKey: true })
    await waitFor(() => expect(posted).toHaveLength(1))
    expect(posted[0]).toMatchObject({ tx_id: '203', reason: '3위 거래 사유' })
  })
})

describe('심사·보고: 다른 거래에 저장되지 않게', () => {
  it('요청한 거래가 목록에 없으면 거래를 고를 때까지 결정 · 보고서 칸을 열지 않는다', async () => {
    render(<ReportPage focusCaseId="C-20220908-999" onBackToDesk={() => {}} />)
    await screen.findByRole('alert')
    expect(picker().value).toBe('')
    expect(screen.queryByRole('button', { name: /담당자 결정/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /보고서 초안/ })).toBeNull()

    fireEvent.change(picker(), { target: { value: 'C-20220908-202' } })
    expect(await screen.findByRole('button', { name: /담당자 결정/ })).toBeTruthy()
    expect(picker().value).toBe('C-20220908-202')
  })

  it('쓰는 중에 더 앞 날짜가 마감돼도 거래가 바뀌지 않고, 두 날 거래를 모두 고를 수 있다', async () => {
    render(<ReportPage focusCaseId={null} onBackToDesk={() => {}} />)
    await waitFor(() => expect(picker().value).toBe('C-20220908-201'))
    const reason = () => screen.getByRole('textbox', { name: '담당자 판단 사유' }) as HTMLTextAreaElement
    fireEvent.change(reason(), { target: { value: '쓰던 사유' } })

    closed['2022-09-07'] = 100
    act(() => refreshFeed())
    await waitFor(() => expect([...picker().options].some((o) => o.value === 'C-20220907-101')).toBe(true))
    expect(picker().value).toBe('C-20220908-201')
    expect(reason().value).toBe('쓰던 사유')
    expect([...picker().options].filter((o) => o.value.startsWith('C-20220908'))).toHaveLength(3)
  })
})

it('비트코인은 6자리까지, 다른 통화는 둘째 자리까지 보인다', () => {
  expect(amountIn(0.003414, 'Bitcoin')).toBe('0.003414')
  expect(amountIn(52427, 'Swiss Franc')).toBe('52,427')
  expect(amountIn(12.5, 'Euro')).toBe('12.50')
})
