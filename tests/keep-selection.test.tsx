// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Row } from '../src/api'
import App from '../src/App'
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
let outsideIds: number[]
let posted: { tx_id: string; reason: string }[]

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {}
  closed = { '2022-09-08': 200 }
  posted = []
  outsideIds = [901]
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
      return Response.json({ ...queue(day, closed[day]), items: rowsOf(day, 900).filter((r) => outsideIds.includes(Number(r.tx_id))).map((r) => ({ ...r, rank: 699 + r.rank! })) })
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

describe('오늘 검토: 보던 거래가 사라지면 1위 거래로 넘어가지 않는다', () => {
  const reason = () => document.querySelector('.decide textarea') as HTMLTextAreaElement | null
  const selected = () => document.querySelector('[data-id][aria-selected="true"]')
  const write = (id: string, text: string) => {
    fireEvent.click(document.querySelector(`[data-id="${id}"]`)!)
    fireEvent.change(reason()!, { target: { value: text } })
  }
  const closeOtherDay = async () => {
    closed = { '2022-09-07': 100 } // 서버는 지금 불러온 하루만 내준다
    act(() => refreshFeed())
    await waitFor(() => expect(document.querySelector('[data-id="101"]')).toBeTruthy())
    await settle()
  }
  const expectEmptied = () => {
    expect(selected()).toBeNull()
    expect(reason()).toBeNull()
    expect(screen.getByRole('alert').textContent).toContain('저장하지 않은 사유')
  }

  it('목록 밖 규칙 경보에 쓰는 중에 목록을 다시 읽어도 거래와 사유가 그대로다', async () => {
    render(<ReviewDesk dayKey="2022-09-08" focusCase={null} onOpenReportReview={() => {}} />)
    await waitFor(() => expect(document.querySelector('[data-id="203"]')).toBeTruthy())
    await act(async () => sendOutside())
    await settle()
    fireEvent.click(screen.getByRole('tab', { name: /목록 밖 규칙 경보/ }))
    write('901', '목록 밖 사유')

    act(() => refreshFeed())
    await settle()

    expect(selected()?.getAttribute('data-id')).toBe('901')
    expect(reason()?.value).toBe('목록 밖 사유')
  })

  it('목록 밖 경보가 오기 전에 그 탭을 눌러도, 도착하면 그 탭에 남아 첫 경보를 고른다', async () => {
    render(<ReviewDesk dayKey="2022-09-08" focusCase={null} onOpenReportReview={() => {}} />)
    await waitFor(() => expect(document.querySelector('[data-id="203"]')).toBeTruthy())
    const outTab = () => screen.getByRole('tab', { name: /목록 밖 규칙 경보/ })
    fireEvent.click(outTab())
    expect(selected()).toBeNull()

    await act(async () => sendOutside())
    await settle()

    expect(outTab().getAttribute('aria-selected')).toBe('true')
    expect(selected()?.getAttribute('data-id')).toBe('901')
  })

  it('거래 흐름에서 특정 거래를 열어 들어온 뒤에도, 목록 밖 탭을 먼저 누르면 그 탭에 남는다', async () => {
    render(<ReviewDesk dayKey="2022-09-08" focusCase="202" onOpenReportReview={() => {}} />)
    await waitFor(() => expect(selected()?.getAttribute('data-id')).toBe('202'))
    const outTab = () => screen.getByRole('tab', { name: /목록 밖 규칙 경보/ })
    fireEvent.click(outTab())

    await act(async () => sendOutside())
    await settle()

    expect(outTab().getAttribute('aria-selected')).toBe('true')
    expect(selected()?.getAttribute('data-id')).toBe('901')
  })

  it('열어 달라고 한 거래가 늦게 온 목록 밖 경보면 첫 경보가 아니라 그 거래를 고른다', async () => {
    outsideIds = [901, 902]
    render(<ReviewDesk dayKey="2022-09-08" focusCase="902" onOpenReportReview={() => {}} />)
    await waitFor(() => expect(document.querySelector('[data-id="203"]')).toBeTruthy())
    fireEvent.click(screen.getByRole('tab', { name: /목록 밖 규칙 경보/ }))

    await act(async () => sendOutside())
    await settle()

    expect(selected()?.getAttribute('data-id')).toBe('902')
  })

  it('보던 날이 다른 날로 바뀌면 선택을 비우고, 쓰던 사유를 안내에 남긴다', async () => {
    render(<ReviewDesk dayKey="2022-09-08" focusCase={null} onOpenReportReview={() => {}} />)
    await waitFor(() => expect(document.querySelector('[data-id="203"]')).toBeTruthy())
    write('203', '아직 저장 안 한 사유')
    await closeOtherDay()
    expectEmptied()
    expect(screen.getByRole('alert').textContent).toContain('아직 저장 안 한 사유')

    fireEvent.click(document.querySelector('[data-id="102"]')!)
    expect(reason()?.value).toBe('')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('서버 목록을 읽는 동안에는 의견 칸을 열지 않는다(예시 목록이 진짜 목록으로 바뀌기 때문)', async () => {
    render(<ReviewDesk dayKey="2022-09-08" focusCase={null} onOpenReportReview={() => {}} />)
    expect(screen.getByText('서버에서 확정 목록을 읽는 중이에요')).toBeTruthy()
    expect(reason()).toBeNull()
    await waitFor(() => expect(document.querySelector('[data-id="203"]')).toBeTruthy())
    expect(reason()).toBeTruthy()
  })

  it('주소에 날짜가 있는 화면에서도 같다', async () => {
    window.location.hash = '#/today?day=2022-09-08'
    render(<App />)
    await waitFor(() => expect(document.querySelector('[data-id="203"]')).toBeTruthy())
    write('203', '주소로 연 사유')
    await closeOtherDay()
    expectEmptied()
    window.location.hash = ''
  })
})

describe('검토·보고: 다른 거래에 저장되지 않게', () => {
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
