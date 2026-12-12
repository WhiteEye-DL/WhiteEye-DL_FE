import { useEffect, useState } from 'react'
import {
  getCaseComparison, getResearchRuns,
  type ResearchCaseRow, type ResearchRun, type ResearchScenario, type ResearchStatus,
} from '../../api'

/**
 * 연구 결과 읽기 전용 API(BE v3.4)를 화면 값으로 바꾼다. 계산하지 않고 받은 값을 그대로 보여 주며,
 * 결과가 없거나 미실행이면 N/A, 예비는 「예비」로 표시한다. 시나리오끼리 낫다 · 못하다는 문구는 만들지 않는다.
 */
export const STATUS_LABEL: Record<ResearchStatus, string> = {
  preliminary: '예비',
  final: '확정',
  not_run: '미실행',
  reference: '참고',
}

export const SCENARIOS: { key: ResearchScenario; label: string }[] = [
  { key: 'A', label: 'A · 은행 시야 모델' },
  { key: 'B1', label: 'B1 · 통계 1개 공유' },
  { key: 'C-ref', label: 'C-ref · 기존 전체 시야' },
]

export type RankCell = {
  /** 화면에 쓸 순위 글자 */
  rank: string
  /** C-ref의 전체 시야 순위(은행 안 순위와 구분) */
  global: string | null
  /** 상태 표시: 예비 · 확정 · 미실행 · 참고 · 결과 없음 */
  status: string
  state: ResearchStatus | 'none'
  inTopK: boolean | null
  k: number | null
}

const n = (value: number | null | undefined) => (value == null ? null : value.toLocaleString('en-US') + '위')

/** 시나리오별 순위 칸. 그 시나리오의 묶음이 있는데 이 거래 행이 없으면 「결과 없음」, 묶음도 없으면 「미실행」 */
export function rankCells(rows: readonly ResearchCaseRow[], runs: readonly ResearchRun[]): Record<ResearchScenario, RankCell> {
  const out = {} as Record<ResearchScenario, RankCell>
  for (const { key } of SCENARIOS) {
    const row = rows.find((r) => r.scenario === key)
    const run = runs.find((r) => r.scenario === key)
    if (!row) {
      out[key] = run && run.status !== 'not_run'
        ? { rank: 'N/A', global: null, status: '결과 없음', state: 'none', inTopK: null, k: null }
        : { rank: 'N/A', global: null, status: '미실행', state: 'not_run', inTopK: null, k: null }
      continue
    }
    const usable = row.status !== 'not_run'
    out[key] = {
      rank: usable ? n(row.rank_in_bank) ?? 'N/A' : 'N/A',
      global: usable ? n(row.rank_global) : null,
      status: STATUS_LABEL[row.status],
      state: row.status,
      inTopK: usable ? row.in_top_k : null,
      k: row.k,
    }
  }
  return out
}

export type CaseResearch =
  | { source: 'loading' }
  | { source: 'api'; cells: Record<ResearchScenario, RankCell>; runs: ResearchRun[] }
  | { source: 'unavailable'; reason: string }

/** 같은 사례 비교(S2)의 순위 칸 — BE가 없거나 연구 결과 폴더가 비면 이유와 함께 알려 준다 */
export function useCaseResearch(txId: string, day: string, bankId: string): CaseResearch {
  const [state, setState] = useState<CaseResearch>({ source: 'loading' })
  useEffect(() => {
    const controller = new AbortController()
    setState({ source: 'loading' })
    Promise.all([
      getCaseComparison({ tx_id: txId, day, bank_id: bankId }, controller.signal),
      getResearchRuns({ bank_id: bankId }, controller.signal),
    ])
      .then(([rows, runs]) => {
        if (runs.length === 0) {
          setState({ source: 'unavailable', reason: 'BE에 연구 결과 파일이 아직 없어요(WHITEEYE_RESEARCH_DIR)' })
          return
        }
        setState({ source: 'api', cells: rankCells(rows, runs), runs })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setState({ source: 'unavailable', reason: `연구 결과 API를 읽지 못했어요 (${error instanceof Error ? error.message : '연결 실패'})` })
      })
    return () => controller.abort()
  }, [txId, day, bankId])
  return state
}
