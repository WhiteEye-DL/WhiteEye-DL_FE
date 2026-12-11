import { describe, expect, it } from 'vitest'
import type { Row, SavedReview } from '../src/api'
import { DAYS } from '../src/data/sample'
import { toReplayRow, toReviewView } from '../src/features/flow/replayRows'

const day = '2022-09-07'
const apiRow: Row = {
  tx_id: '100',
  timestamp: '2022-09-07T13:05:00',
  sender: '11:8000A1',
  receiver: '22:8000B2',
  amount_usd: 12500,
  payment_format: 'ACH',
  score: 3.21,
  rank: 7,
  cluster_id: null,
  criteria: [1, 2],
  rule_hits: [{ rule_id: 'R-01', reason: '1만 달러 넘는 송금' }],
  review: null,
}

describe('재생 거래 화면 변환', () => {
  it('API 순위와 규칙 사유를 시안 데이터와 같은 표시 필드로 변환한다', () => {
    const sample = DAYS[0].cases.find((entry) => entry.tx_id === apiRow.tx_id)!
    const fromApi = toReplayRow(apiRow, day)
    const fromSample = toReplayRow(sample, day)

    expect(fromApi).toMatchObject({
      id: '100',
      case_id: 'C-20220907-100',
      day,
      rank: sample.rank_in_day,
      score: fromSample.score,
      cluster_id: null,
      criteria: fromSample.criteria,
      rule_hits: fromSample.rule_hits,
      candidate: { minute: 785, usd: fromSample.candidate.usd },
    })
    expect(fromSample).toMatchObject({ id: sample.id, case_id: sample.case_id, cluster_id: sample.cluster })
  })

  it('점수 없는 관련 거래와 목록 밖 규칙 경보도 유지한다', () => {
    const related = toReplayRow({ ...apiRow, timestamp: '2022-09-06T23:59:00', score: null, rank: null }, day)
    const alert = DAYS[0].outOfListRules[0]
    const fromSample = toReplayRow(alert, day)

    expect(related).toMatchObject({ day: '2022-09-06', rank: null, score: null, cluster_id: null, candidate: { minute: 0 } })
    expect(fromSample).toMatchObject({ id: alert.id, rank: alert.rank_in_day, cluster_id: null, rule_hits: alert.rule_hits })
  })

  it('API 의견은 날짜와 tx_id를 맞추고 시안 의견은 기존 case_id를 사용한다', () => {
    const saved: SavedReview = {
      id: 12, tx_id: apiRow.tx_id, day, opinion: 'investigate', reason: '사유',
      created_at: '2026-12-10T11:00:00', visible_until: '2022-09-08T00:00:00',
      alert_received_at: null, related_tx_ids: [],
    }
    const row = toReplayRow(apiRow, day)
    const mock = { caseId: row.case_id, opinion: saved.opinion, reason: saved.reason, savedAt: saved.created_at, by: '담당자' }

    expect(toReviewView(saved, row)).toEqual({
      caseId: row.case_id, opinion: saved.opinion, reason: saved.reason, savedAt: saved.created_at,
    })
    expect(toReviewView({ ...saved, day: '2022-09-08' }, row)).toBeNull()
    expect(toReviewView({ ...saved, tx_id: '101' }, row)).toBeNull()
    expect(toReviewView(mock, row)).toEqual(mock)
  })
})
