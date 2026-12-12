import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SavedReview } from '../src/api'
import { absorbReviews, resetLoadedReviewsForTest, reviewKeyFor, saveOpinion } from '../src/features/live/reviewSync'
import { latest } from '../src/store/reviews'
import type { Day } from '../src/types'

const fetchMock = vi.fn<typeof fetch>()

const day: Day = {
  key: '2022-09-07',
  label: '9월 7일',
  k: 500,
  cases: [{
    id: '100', tx_id: '100', case_id: 'C-20220907-100', name: '거래 100', score: 3, rank_in_day: 1,
    model_run_id: 'm1', criteria: [], cluster: '묶음 없음', headline: '',
    candidate: { id: '100', minute: 600, from: '1:A', to: '2:B', usd: 10, format: 'ACH' },
    evidence: [], rule_hits: [],
  }],
  outOfListRules: [],
}

const saved = (id: number, tx: string, created: string, by: string | null = null): SavedReview => ({
  id, tx_id: tx, day: '2022-09-07', opinion: 'investigate', reason: `사유 ${id}`,
  related_tx_ids: [], visible_until: '2022-09-08T00:00:00', alert_received_at: null, created_at: created, by,
})

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('VITE_API_BASE_URL', '')
  resetLoadedReviewsForTest()
})

afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('담당자 의견 ↔ BE /reviews', () => {
  it('BE 목록이면 POST /reviews가 성공한 뒤에 화면 기록에 쌓는다 (작성자 by 포함)', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(saved(1, '100', '2026-12-12T10:00:00', '담당자A'), { status: 201 }))
    const kind = await saveOpinion({ key: 'C-20220907-100', txId: '100', opinion: 'investigate', reason: '확인 필요', by: '담당자A', source: 'api' })
    expect(kind).toBe('new')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/reviews')
    expect(JSON.parse(String(init?.body))).toEqual({ tx_id: '100', opinion: 'investigate', reason: '확인 필요', by: '담당자A' })
    expect(latest('C-20220907-100')).toMatchObject({ opinion: 'investigate', by: '담당자A' })
  })

  it('BE 저장이 실패하면 화면 기록에 쌓지 않고 오류를 넘긴다', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ detail: '사유가 비었습니다' }, { status: 422 }))
    await expect(saveOpinion({ key: 'C-20220907-999', txId: '999', opinion: 'exclude', reason: ' ', source: 'api' }))
      .rejects.toThrow('사유가 비었습니다')
    expect(latest('C-20220907-999')).toBeUndefined()
  })

  it('시연 데이터면 BE를 부르지 않는다', async () => {
    await saveOpinion({ key: 'C-20220909-A', txId: 'A', opinion: 'exclude', reason: '정상 거래', source: 'sample' })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(latest('C-20220909-A')?.opinion).toBe('exclude')
  })

  it('BE에 쌓인 의견은 오래된 순으로 한 번만 옮기고, 목록 밖 거래는 경보 키로 둔다', () => {
    const rows = [saved(3, '100', '2026-12-12T11:00:00'), saved(2, '100', '2026-12-12T09:00:00'), saved(4, '555', '2026-12-12T09:30:00')]
    expect(absorbReviews(rows, day)).toBe(3)
    expect(absorbReviews(rows, day)).toBe(0)
    expect(latest('C-20220907-100')?.reason).toBe('사유 3')
    expect(reviewKeyFor(rows[2], day)).toBe('out:2022-09-07:555')
    expect(latest('out:2022-09-07:555')?.reason).toBe('사유 4')
  })
})
