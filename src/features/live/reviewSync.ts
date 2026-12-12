import { useEffect, useState } from 'react'
import { getHistory, getReviews, postReview } from '../../api'
import type { SavedReview } from '../../api'
import { latest, record } from '../../store/reviews'
import type { Day, Opinion, Review } from '../../types'
import type { FeedSource } from './dayFeed'

/**
 * 담당자 의견을 BE에 저장하고 읽는다.
 * BE 목록(source 'api')이면 POST /reviews가 성공한 뒤에만 화면 기록(store/reviews)에 한 줄 더한다.
 * 시연 데이터면 지금처럼 화면 기록에만 쌓는다(새로고침하면 사라짐).
 */
export type SaveInput = {
  /** 화면 기록의 키: 목록 안은 case_id, 목록 밖 경보는 out:<day>:<id> */
  key: string
  txId: string
  opinion: Opinion
  reason: string
  by?: string
  source: FeedSource
}

/** 화면 기록에 이미 옮긴 BE 의견 id */
const loadedIds = new Set<number>()
/** 화면 기록 키마다 마지막으로 반영한 BE 의견 id — 이보다 작은(먼저 저장된) 의견이 늦게 와도 맨 뒤에 쌓지 않는다 */
const newestId = new Map<string, number>()

function markLoaded(key: string, id: number) {
  loadedIds.add(id)
  newestId.set(key, Math.max(newestId.get(key) ?? 0, id))
}

export async function saveOpinion({ key, txId, opinion, reason, by, source }: SaveInput): Promise<'new' | 'edit'> {
  const name = by?.trim() || undefined
  if (source === 'api') {
    const kind = latest(key) ? 'edit' : 'new'   // 저장 응답보다 그날 목록이 먼저 와도 첫 저장은 new
    const saved = await postReview({ tx_id: txId, opinion, reason, ...(name ? { by: name } : {}) })
    if (loadedIds.has(saved.id)) {               // 그날 목록으로 이미 옮겼으면 다시 쌓지 않는다
      newestId.set(key, Math.max(newestId.get(key) ?? 0, saved.id))
      return kind
    }
    markLoaded(key, saved.id)
    record(key, opinion, reason, name)
    return kind
  }
  return record(key, opinion, reason, name)
}

/** BE에 이미 쌓인 의견의 화면 기록 키. 목록 안 거래면 case_id, 아니면 목록 밖 경보 키 */
export function reviewKeyFor(review: SavedReview, day: Day): string {
  const item = day.cases.find((entry) => entry.tx_id === review.tx_id)
  return item ? item.case_id : `out:${day.key}:${review.tx_id}`
}

/** 테스트용 */
export function resetLoadedReviewsForTest() {
  loadedIds.clear()
  newestId.clear()
}

/**
 * BE에 쌓인 의견을 오래된 순으로 화면 기록에 옮긴다. 같은 의견(id)은 한 번만 옮긴다.
 * 그 거래에 이미 더 나중 의견(더 큰 id)을 반영했으면 늦게 온 옛 의견은 쌓지 않는다 — 최신 의견이 옛 것으로 되돌아가지 않게.
 * (옛 의견은 이력 화면에서 BE 기록으로 그대로 보인다)
 */
export function absorbReviews(reviews: SavedReview[], day: Day): number {
  let added = 0
  for (const review of [...reviews].sort((a, b) => a.id - b.id)) {
    if (loadedIds.has(review.id)) continue
    const key = reviewKeyFor(review, day)
    const stale = review.id < (newestId.get(key) ?? 0)
    markLoaded(key, review.id)
    if (stale) continue
    record(key, review.opinion, review.reason, review.by ?? undefined)
    added += 1
  }
  return added
}

/** BE 목록을 보는 동안, 그날 BE에 저장된 의견을 읽어 진행률 · 검토 표시에 반영한다. */
export function useServerReviews(day: Day | undefined, source: FeedSource): string | null {
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (source !== 'api' || !day) return
    const controller = new AbortController()
    getReviews(day.key, controller.signal).then(
      (reviews) => {
        absorbReviews(reviews, day)
        setError(null)
      },
      (reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'BE 의견을 읽지 못했어요.')
      },
    )
    return () => controller.abort()
  }, [day, source])
  return error
}

/** BE 목록이면 의견 이력을 서버 기록(저장 시각 · 작성자 그대로)으로 보여 준다. */
export function useServerHistory(key: string | null, txId: string | null, source: FeedSource, version: number): Review[] | null {
  const [result, setResult] = useState<{ id: string; rows: Review[] } | null>(null)
  useEffect(() => {
    if (source !== 'api' || !txId || !key) return
    const controller = new AbortController()
    getHistory(txId, controller.signal).then(
      (rows) => setResult({
        id: txId,
        rows: rows.map((row) => ({
          caseId: key,
          opinion: row.opinion,
          reason: row.reason,
          by: row.by ?? '담당자',
          savedAt: row.created_at,
        })),
      }),
      () => undefined,
    )
    return () => controller.abort()
  }, [key, txId, source, version])
  if (source !== 'api' || !txId || result?.id !== txId) return null
  return result.rows
}
