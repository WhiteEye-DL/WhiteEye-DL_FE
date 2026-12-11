import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Row } from '../src/api'
import { DAYS } from '../src/data/sample'
import { OUT_OF_LIST_SHOWN, loadFeed, queueToDay, rowToCase, withRuleOutside } from '../src/features/live/dayFeed'

const fetchMock = vi.fn<typeof fetch>()

const row: Row = {
  tx_id: '3510079',
  timestamp: '2022-09-07T13:05:30',
  sender: '70:100428660',
  receiver: '217680:807B2F0E0',
  amount_usd: 3697.58,
  payment_format: 'Cheque',
  score: 0.91,
  rank: 3,
  rule_hits: [{ rule_id: 'R-02', reason: '입금 후 바로 송금' }],
  criteria: [2],
  cluster_id: null,
  review: null,
}

const queue = (day: string, items: Row[]) => ({
  day, k: 500, model_run_id: 'lgbm-relhist-common_v1-s42',
  n_rule_hits: 1, n_rule_in_queue: 1, n_rule_outside: 0, n_clusters: 0, items,
})

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('VITE_API_BASE_URL', '')
})

afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('BE 확정 목록 → 오늘 검토 화면 모양', () => {
  it('Row를 검토 건으로 바꾸고 case_id는 BE 형식(C-YYYYMMDD-tx_id)을 쓴다', () => {
    const item = rowToCase(row, '2022-09-07', 'm1')
    expect(item.case_id).toBe('C-20220907-3510079')
    expect(item.rank_in_day).toBe(3)
    expect(item.candidate).toMatchObject({ from: '70:100428660', usd: 3697.58, format: 'Cheque' })
    expect(Math.floor(item.candidate.minute)).toBe(13 * 60 + 5)
    expect(item.rule_hits).toEqual([{ rule_id: 'R-02', reason_text: '입금 후 바로 송금' }])
    expect(item.evidence).toEqual([])
    expect(item.cluster).toBe('묶음 없음')
  })

  it('목록 밖 규칙 경보는 점수 상위 일부만 싣고 전체 건수는 따로 둔다', () => {
    const many = Array.from({ length: OUT_OF_LIST_SHOWN + 20 }, (_, i) => ({ ...row, tx_id: String(i), score: i / 1000, rank: 10000 - i }))
    const day = withRuleOutside(queueToDay(queue('2022-09-07', [row])), queue('2022-09-07', many))
    expect(day.outOfListRules).toHaveLength(OUT_OF_LIST_SHOWN)
    expect(day.outOfListTotal).toBe(OUT_OF_LIST_SHOWN + 20)
    expect(day.outOfListRules[0].tx_id).toBe(String(OUT_OF_LIST_SHOWN + 19))
  })

  it('마감된 날만 모으고, 마감 전(409)인 날은 건너뛴다', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/days') return Response.json(['2022-09-07', '2022-09-09'])
      if (url.includes('2022-09-09')) return Response.json({ detail: '마감 전' }, { status: 409 })
      if (url.endsWith('/queue')) return Response.json(queue('2022-09-07', [row]))
      return Response.json(queue('2022-09-07', []))
    })

    const feed = await loadFeed()
    expect(feed.source).toBe('api')
    expect(feed.days.map((d) => d.key)).toEqual(['2022-09-07'])
    expect(feed.days[0].label).toBe('9월 7일')
    expect(feed.days[0].cases[0].model_run_id).toBe('lgbm-relhist-common_v1-s42')
  })

  it('BE에 연결하지 못하면 시연 데이터로 돌아가고 이유를 남긴다', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const feed = await loadFeed()
    expect(feed.source).toBe('sample')
    expect(feed.days).toBe(DAYS)
    expect(feed.note).toContain('BE에 연결하지 못해')
  })

  it('마감된 날이 하나도 없으면 시연 데이터와 함께 재생해 마감하라고 알린다', async () => {
    fetchMock.mockImplementation(async (input) => String(input) === '/api/days'
      ? Response.json(['2022-09-07'])
      : Response.json({ detail: '마감 전' }, { status: 409 }))
    const feed = await loadFeed()
    expect(feed.source).toBe('sample')
    expect(feed.note).toContain('아직 마감된 날이 없어')
  })
})
