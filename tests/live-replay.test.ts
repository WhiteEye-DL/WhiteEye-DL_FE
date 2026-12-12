import { describe, expect, it } from 'vitest'
import type { Row, Snapshot } from '../src/api'
import { arrivals, snapshotToDay } from '../src/features/flow/useLiveReplay'

const row = (tx_id: string, rules: boolean, timestamp = '2022-09-07T10:09:00'): Row => ({
  tx_id, timestamp, sender: '1:A', receiver: '2:B', amount_paid: 100, payment_currency: 'US Dollar',
  amount_received: 100, receiving_currency: 'US Dollar', amount_usd: 100, payment_format: 'ACH',
  score: 3, rank: 1, cluster_id: null, criteria: [],
  rule_hits: rules ? [{ rule_id: 'R-01', reason: '분산 송금' }] : [],
} as unknown as Row)

const snap = (t: string, queue: Row[], outside: Row[] = [], day = '2022-09-07'): Snapshot => ({
  type: 'snapshot', day, t, processed_until: t, lag_seconds: 0, playing: true, speed: 60, closed: false,
  k: 500, model_run_id: 'm1', processed: 10, queue_status: 'provisional', queue_top: queue,
  n_rule_hits: 0, n_rule_in_queue: 0, n_rule_outside: outside.length, rule_outside_recent: outside,
  n_clusters: null, dropped: [],
})

describe('arrivals', () => {
  it('처음 받은 스냅샷에 있던 거래는 경보로 띄우지 않는다', () => {
    const seen = new Set<string>()
    expect(arrivals(null, snap('2022-09-07T10:00:00', [row('1', false)]), seen)).toEqual([])
    expect(seen.has('1')).toBe(true)
  })

  it('검토 목록에 새로 든 거래만 경보가 되고(목록 밖 규칙 경보는 제외), 규칙이 없으면 AI만 찾은 거래다', () => {
    const seen = new Set<string>()
    const first = snap('2022-09-07T10:00:00', [row('1', false)])
    arrivals(null, first, seen)
    const fresh = arrivals(first, snap('2022-09-07T11:00:00', [row('1', false), row('2', false), row('4', true)], [row('3', true)]), seen)
    expect(fresh.map((a) => [a.id, a.aiOnly])).toEqual([['2', true], ['4', false]])
  })

  it('다시 불러오면(시각이 뒤로 감) 본 목록을 비우고 다시 경보를 띄운다', () => {
    const seen = new Set<string>()
    const late = snap('2022-09-07T20:00:00', [row('1', false)])
    arrivals(null, late, seen)
    const fresh = arrivals(late, snap('2022-09-07T00:10:00', [row('1', false)]), seen)
    expect(fresh.map((a) => a.id)).toEqual(['1'])
  })
})

describe('snapshotToDay', () => {
  it('잠정 목록과 목록 밖 규칙 경보를 하루 모양으로 옮긴다', () => {
    const day = snapshotToDay(snap('2022-09-07T11:00:00', [row('1', false)], [row('3', true)]))
    expect(day).toMatchObject({ key: '2022-09-07', label: '9월 7일', k: 500, outOfListTotal: 1 })
    expect(day.cases[0]).toMatchObject({ id: '1', case_id: 'C-20220907-1', cluster: '묶음 없음' })
    expect(day.outOfListRules[0].rule_hits[0].reason_text).toBe('분산 송금')
  })
})
