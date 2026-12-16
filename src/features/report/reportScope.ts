import type { FeedSource } from '../live/dayFeed'

/**
 * 검토 · 보고에서 다루는 서버 목록 거래 수. 분석 의견 저장본(RAG)이 그날 상위 20건에만 있어서
 * 21위부터는 검토 · 보고에서 고를 수 없게 한다(오늘 검토에서는 그대로 보고 의견을 남길 수 있다).
 * 시연 데이터(sample)는 순위와 상관없이 그대로 둔다.
 */
export const REPORT_TOP_N = 20

/** 서버 목록 거래 중 검토 · 보고 범위(상위 20건) 밖이면 true */
export function outsideReportScope(rank: number, source: FeedSource): boolean {
  return source === 'api' && rank > REPORT_TOP_N
}
