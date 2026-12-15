import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usableGrafanaUrl } from '../src/app/Shell'
import { DAYS, money, usd } from '../src/data/sample'
import { resetFeedForTest } from '../src/features/live/dayFeed'
import { criterionValues, refLabels, shortAccounts, unknownReason } from '../src/ui/plainText'
import ReviewDesk from '../src/views/ReviewDesk'

describe('화면에 쓰는 쉬운 말', () => {
  it('개발용 값 이름을 바꾸고, 모르는 이름은 감추지 않는다', () => {
    expect(criterionValues({ n_receivers: 2173 })).toBe('24시간 동안 돈을 보낸 곳 2,173곳')
    expect(criterionValues({ prior_median_usd: null, n_prior_sends: 1 })).toBe('이전 송금 1건')
    expect(criterionValues({ new_value: 3 })).toBe('new_value 3')
  })

  it('판단 불가의 이유를 기준과 시야에 맞게 말한다', () => {
    expect(unknownReason({ id: 5 }, '070')).toContain('다른 은행 계좌')
    expect(unknownReason({ id: 3 }, '070')).toContain('다른 은행 계좌')
    expect(unknownReason({ id: 4 }, '070')).toContain('이전 송금이 부족')
  })

  it('근거 위치를 이름으로 바꾸고 같은 이름은 한 번만 쓴다', () => {
    expect(refLabels(['tx:1.sender', 'tx:2.sender', 'crit:1.n_receivers', 'agg:sender_in_24h_usd_sum']))
      .toEqual(['보낸 계좌', '검토 기준 ①', '보낸 계좌 24시간 입금액'])
  })

  it('짧은 계좌 번호가 서로 겹치면 구분될 때까지 늘린다', () => {
    const short = shortAccounts(['70:100428660', '12:900028660', '8021'])
    expect(new Set(short.values()).size).toBe(3)
    expect(short.get('8021')).toBe('8021')
  })

  it('금액은 어디서나 센트까지만 보인다', () => {
    expect(money(119887.766)).toBe('119,887.77')
    expect(usd(1200)).toBe('1,200달러')
    expect(money(10.5)).toBe('10.50')
  })
})

describe('Grafana 링크', () => {
  it('localhost 주소는 이 PC에서 연 화면에만 보인다', () => {
    expect(usableGrafanaUrl('http://localhost:3000', 'localhost')).toBe('http://localhost:3000')
    expect(usableGrafanaUrl('http://localhost:3000', 'example.vercel.app')).toBeUndefined()
    expect(usableGrafanaUrl('https://grafana.example.com', 'example.vercel.app')).toBe('https://grafana.example.com')
    expect(usableGrafanaUrl('', 'localhost')).toBeUndefined()
  })
})

describe('오늘 검토 — 서버 거래', () => {
  let root: Root
  let host: HTMLDivElement
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    Element.prototype.scrollIntoView = () => {}
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    host.remove()
    resetFeedForTest()
    vi.unstubAllGlobals()
  })
  const show = async (source: 'api' | 'sample') => {
    const item = { ...DAYS[0].cases[0], criteria: [1 as const] }
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async (input) => (String(input).endsWith('/case-facts')
      ? Response.json({ view_bank: '070', criteria: [{ id: 5, met: null, values: {}, evidence_tx_ids: [] }, { id: 2, met: false, values: {}, evidence_tx_ids: [] }] })
      : Response.json({ detail: '없음' }, { status: 404 }))))
    resetFeedForTest({ status: 'ready', source, days: [{ ...DAYS[0], cases: [item] }], note: null })
    await act(async () => root.render(<ReviewDesk dayKey={DAYS[0].key} focusCase={null} onOpenReportReview={() => {}} />))
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
  }

  it('기준 ⑤ 판단 불가와 이유를 보이고, 모르는 지난 기록은 지어내지 않는다', async () => {
    await show('api')
    const [one, two, , , five] = [...host.querySelectorAll('.crit li')].map((li) => li.textContent)
    expect(one).toContain('해당')
    expect(two).toContain('미해당')
    expect(two).not.toContain('아님')
    expect(five).toContain('판단 불가')
    expect(five).toContain('받는 계좌가 다른 은행 계좌')
    const history = host.querySelector('.hist')!.textContent!
    expect(history).not.toContain('부터 보임')
    expect(history).not.toContain('지난 경보 없음')
    expect(history).toContain('이날 확정 목록에 보낸 거래 1건')
  })

  it('예시 목록은 날짜와 안내에 예시라고 쓴다', async () => {
    await show('sample')
    expect(host.querySelector('.date')!.textContent).toContain('(예시)')
    expect(host.querySelector('.feed')!.textContent).toContain('실제 재생한 거래가 아니라')
  })
})
