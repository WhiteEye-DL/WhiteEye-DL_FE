import type { Row, SavedReview } from '../../api'
import type { Criterion, OutOfListRuleAlert, Review, RuleHit, Txn, UnifiedCase } from '../../types'

type ReplayRowSource = Row | UnifiedCase | OutOfListRuleAlert

export interface ReplayRowView {
  id: string
  tx_id: string
  case_id: string
  day: string
  name: string
  candidate: Txn
  score: number | null
  /** 재생 중 API 순위는 잠정, 마감 후 API 또는 샘플 순위는 그날의 확정 순위입니다. */
  rank: number | null
  cluster_id: string | null
  criteria: Criterion[]
  rule_hits: RuleHit[]
}

type ReviewView = Omit<Review, 'by'> & { by?: string }

export function caseIdFor(day: string, txId: string): string {
  return 'C-' + day.replaceAll('-', '') + '-' + txId
}

export function replayMinute(timestamp: string, day: string): number {
  const date = timestamp.slice(0, 10)
  if (date < day) return 0
  if (date > day) return 1440
  return Number(timestamp.slice(11, 13)) * 60 + Number(timestamp.slice(14, 16)) + Number(timestamp.slice(17, 19)) / 60
}

export function toReplayRow(row: ReplayRowSource, day: string): ReplayRowView {
  const rule_hits = row.rule_hits.map((rule) => ({
    rule_id: rule.rule_id,
    reason_text: 'reason' in rule ? rule.reason : rule.reason_text,
  }))

  if ('timestamp' in row) {
    const transactionDay = row.timestamp.slice(0, 10)
    return {
      id: row.tx_id,
      tx_id: row.tx_id,
      case_id: caseIdFor(transactionDay, row.tx_id),
      day: transactionDay,
      name: '거래 ' + row.tx_id,
      candidate: {
        id: row.tx_id,
        minute: replayMinute(row.timestamp, day),
        from: row.sender,
        to: row.receiver,
        usd: Math.round(row.amount_usd * 100) / 100,
        format: row.payment_format,
      },
      score: row.score,
      rank: row.rank,
      cluster_id: row.cluster_id,
      criteria: row.criteria,
      rule_hits,
    }
  }

  const inQueue = 'candidate' in row
  return {
    id: row.id,
    tx_id: row.tx_id,
    case_id: inQueue ? row.case_id : caseIdFor(day, row.tx_id),
    day,
    name: inQueue ? row.name : '거래 ' + row.tx_id,
    candidate: inQueue ? row.candidate : row.txn,
    score: row.score,
    rank: row.rank_in_day,
    cluster_id: inQueue ? row.cluster : null,
    criteria: inQueue ? row.criteria : [],
    rule_hits,
  }
}

export function toReviewView(review: SavedReview | Review, row: ReplayRowView): ReviewView | null {
  if ('caseId' in review) return review.caseId === row.case_id ? review : null
  if (review.tx_id !== row.tx_id || review.day !== row.day) return null
  return { caseId: row.case_id, opinion: review.opinion, reason: review.reason, savedAt: review.created_at }
}
