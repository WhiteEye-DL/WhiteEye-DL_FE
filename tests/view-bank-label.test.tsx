// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Row } from '../src/api'
import { queueToDay, resetFeedForTest, viewLabel } from '../src/features/live/dayFeed'
import ReviewDesk from '../src/views/ReviewDesk'

const row: Row = {
  tx_id: '3663508', timestamp: '2022-09-07T20:27:00', sender: '70:100428978', receiver: '116:80E461190',
  amount_usd: 57298.84, payment_format: 'Cheque', score: 1.09, rank: 1, rule_hits: [], criteria: [1],
  cluster_id: null, review: null,
}
const day = queueToDay({
  day: '2022-09-07', k: 500, model_run_id: 'm1', n_rule_hits: 0, n_rule_in_queue: 0, n_rule_outside: 0, n_clusters: 0, items: [row],
})

let root: Root
let host: HTMLDivElement

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  Element.prototype.scrollIntoView = () => {} // jsdom에 없다
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  resetFeedForTest()
  vi.unstubAllGlobals()
})

async function feedLine(source: 'api' | 'sample', facts: () => Response) {
  vi.stubGlobal('fetch', vi.fn<typeof fetch>(async (input) =>
    String(input).endsWith('/case-facts') ? facts() : Response.json({ detail: '없음' }, { status: 404 })))
  resetFeedForTest({ status: 'ready', source, days: [day], note: null })
  await act(async () => root.render(<ReviewDesk dayKey={day.key} focusCase={null} onOpenReportReview={() => {}} />))
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
  return host.querySelector('.feed')?.textContent
}

it('은행 번호는 받은 문자열 그대로 쓰고, 값이 없으면 시야를 짐작하지 않는다', () => {
  expect(viewLabel('070')).toBe('070 은행 시야')
  expect(viewLabel(null)).toBe('전체 시야')
  expect(viewLabel(undefined)).toBeNull()
})

it('은행 시야 빌드면 오늘 검토에 은행 번호가 보인다', async () => {
  expect(await feedLine('api', () => Response.json({ view_bank: '070', criteria: [] }))).toContain('070 은행 시야')
})

it('전체 시야 빌드면 전체 시야라고 보인다', async () => {
  expect(await feedLine('api', () => Response.json({ view_bank: null, criteria: [] }))).toContain('전체 시야')
})

it('시야 값을 읽지 못하면 표시하지 않는다', async () => {
  const line = await feedLine('api', () => Response.json({ detail: '오류' }, { status: 500 }))
  expect(line).toContain('서버 확정 목록')
  expect(line).not.toContain('시야')
})

it('시연 데이터에는 시야를 붙이지 않는다', async () => {
  expect(await feedLine('sample', () => Response.json({ view_bank: '070', criteria: [] }))).not.toContain('시야')
})
