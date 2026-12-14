// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DAYS } from '../src/data/sample'
import type { FlowControls } from '../src/features/flow/useLiveReplay'
import { FlowPage } from '../src/features/flow/FlowPage'
import { TransactionPreview } from '../src/features/flow/TransactionPreview'

vi.mock('../src/features/flow/FlowGraph3D', () => ({ FlowGraph3D: () => null }))
vi.mock('../src/features/flow/Radar', () => ({ Radar: () => null }))
vi.mock('../src/components/HourChart', () => ({ default: () => null }))

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const NOTE = 'R-03 · R-05는 070 은행에서 보이는 거래만으로 판단'
const missed = DAYS[0].cases.find((entry) => entry.rule_hits.length === 0)!
const hit = DAYS[0].cases.find((entry) => entry.rule_hits.length > 0)!
const rules = (dialog: HTMLElement) => within(dialog).getByRole('heading', { name: '모의 규칙' }).parentElement!.textContent

const controls = (over: Partial<FlowControls>) => ({
  source: 'api', days: [DAYS[0].key], processed: 10, note: null, day: DAYS[0], minute: 1440, speed: 60,
  closed: true, running: false, alerts: [], alertLog: [], acknowledgeAlert: vi.fn(), loadDay: vi.fn(),
  restart: vi.fn(), setSpeed: vi.fn(), setPlaying: vi.fn(), ...over,
}) as FlowControls

describe('모의 규칙 미적중의 판단 범위', () => {
  it('은행 시야에서는 미적중 거래에만 R-03 · R-05의 범위를 알린다', () => {
    const { rerender } = render(<TransactionPreview entry={missed} viewBank="070" onClose={vi.fn()} onOpenReview={vi.fn()} />)
    expect(rules(screen.getByRole('dialog'))).toContain(NOTE)
    rerender(<TransactionPreview entry={hit} viewBank="070" onClose={vi.fn()} onOpenReview={vi.fn()} />)
    expect(rules(screen.getByRole('dialog'))).not.toContain(NOTE)
    rerender(<TransactionPreview entry={missed} viewBank={null} onClose={vi.fn()} onOpenReview={vi.fn()} />)
    expect(rules(screen.getByRole('dialog'))).not.toContain('R-03')
  })

  it('머리줄 「모의 규칙 미적중」 설명에도 서버가 알려 준 시야로 나온다', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async (input) => String(input).includes('/case-facts')
      ? Response.json({ view_bank: '070' }) : Response.json({ detail: '없음' }, { status: 404 })))
    render(<FlowPage onOpenReview={vi.fn()} controls={controls({})} />)
    await vi.waitFor(() => expect(document.querySelector('dt[title*="미적중"]')?.getAttribute('title')).toContain(NOTE))
  })
})

describe('최근 경보의 짧은 계좌', () => {
  it('다른 줄에 끝 네 자리가 같은 계좌가 있으면 구분될 때까지 늘린다', () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async () => Response.json({ detail: '없음' }, { status: 404 })))
    const at = (id: string, from: string, minute: number) => ({
      ...missed, id, tx_id: id, candidate: { ...missed.candidate, id, from, to: '9:ZZZZ1111', minute } })
    const day = { ...DAYS[0], outOfListRules: [], cases: [at('a', '70:100428660', 10), at('b', '12:900038660', 20)] }
    render(<FlowPage onOpenReview={vi.fn()} controls={controls({ day })} />)
    const names = within(screen.getByRole('table', { name: '최근 경보' })).getAllByRole('button').map((b) => b.textContent!.split(' → ')[0])
    expect(new Set(names).size).toBe(2)
  })
})
