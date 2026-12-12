import { useEffect, useState } from 'react'
import {
  getCaseComparison, getResearchMetrics, getResearchRuns,
  type ResearchCaseRow, type ResearchMetric, type ResearchRun, type ResearchScenario, type ResearchStatus,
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
  key: string
  scenario: ResearchScenario
  label: string
  /** 그 결과를 낸 모델. 묶음이 없는 조건은 null */
  model: string | null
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

/**
 * 결과 묶음(run)마다 순위 한 줄. 같은 조건에 모델이 여러 개면 모두 보여 주고, 거래 행은 run_id로만 잇는다
 * (조건만 보고 첫 행을 쓰면 다른 모델 순위가 나온다). 조건 안에서는 모델 이름 순이라 좋고 나쁨의 순서가 아니다.
 * 묶음이 있는데 이 거래 행이 없으면 「결과 없음」, 조건에 묶음이 없으면 「미실행」.
 */
export function rankCells(rows: readonly ResearchCaseRow[], runs: readonly ResearchRun[]): RankCell[] {
  return SCENARIOS.flatMap(({ key: scenario, label }): RankCell[] => {
    const empty = { scenario, label, rank: 'N/A', global: null, inTopK: null, k: null }
    const own = runs.filter((run) => run.scenario === scenario)
      .sort((a, b) => a.model_id.localeCompare(b.model_id) || a.run_id.localeCompare(b.run_id))
    if (!own.length) return [{ ...empty, key: scenario, model: null, status: '미실행', state: 'not_run' }]
    return own.map((run) => {
      const base = { ...empty, key: run.run_id, model: run.model_id }
      const row = rows.find((r) => r.run_id === run.run_id)
      if (run.status === 'not_run' || row?.status === 'not_run') return { ...base, status: '미실행', state: 'not_run' }
      if (!row) return { ...base, status: '결과 없음', state: 'none' }
      return {
        ...base,
        rank: n(row.rank_in_bank) ?? 'N/A',
        global: n(row.rank_global),
        status: STATUS_LABEL[row.status],
        state: row.status,
        inTopK: row.in_top_k,
        k: row.k,
      }
    })
  })
}

/** 그날 은행 관여 후보 수(metrics의 n_candidates). manifest의 candidate_count는 이틀 합계라 쓰지 않는다. 값이 없거나 묶음끼리 다르면 null */
export function dayCandidates(metrics: readonly ResearchMetric[], day: string): number | null {
  const counts = new Set(metrics.filter((m) => m.day === day && m.n_candidates != null).map((m) => m.n_candidates!))
  return counts.size === 1 ? [...counts][0] : null
}

/** A와 B1을 다른 데이터 버전으로 냈으면 true — 나란히 비교하기 전에 알려 준다 */
export function dataVersionsDiffer(runs: readonly ResearchRun[]): boolean {
  const used = runs.filter((run) => run.status !== 'not_run' && run.scenario !== 'C-ref' && run.data_version)
  return new Set(used.map((run) => run.data_version)).size > 1
}

export type CaseResearch =
  | { source: 'loading' }
  | { source: 'api'; cells: RankCell[]; runs: ResearchRun[]; candidates: number | null }
  /** failed: BE를 읽지 못해 실행 여부를 모름(결과 파일이 비어 있는 것과 구분) */
  | { source: 'unavailable'; reason: string; failed: boolean }

/** 같은 사례 비교(S2)의 순위 칸 — BE가 없거나 연구 결과 폴더가 비면 이유와 함께 알려 준다 */
export function useCaseResearch(txId: string, day: string, bankId: string): CaseResearch {
  const [state, setState] = useState<CaseResearch>({ source: 'loading' })
  useEffect(() => {
    const controller = new AbortController()
    setState({ source: 'loading' })
    Promise.all([
      getCaseComparison({ tx_id: txId, day, bank_id: bankId }, controller.signal),
      getResearchRuns({ bank_id: bankId }, controller.signal),
      // 후보 수는 제목에만 쓰므로 못 읽어도 순위는 보여 준다
      getResearchMetrics({ bank_id: bankId, day }, controller.signal).catch(() => []),
    ])
      .then(([rows, runs, metrics]) => {
        if (controller.signal.aborted) return
        if (runs.length === 0) {
          setState({ source: 'unavailable', reason: 'BE에 연구 결과 파일이 아직 없어요(WHITEEYE_RESEARCH_DIR)', failed: false })
          return
        }
        setState({ source: 'api', cells: rankCells(rows, runs), runs, candidates: dayCandidates(metrics, day) })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setState({ source: 'unavailable', reason: `연구 결과 API를 읽지 못했어요 (${error instanceof Error ? error.message : '연결 실패'})`, failed: true })
      })
    return () => controller.abort()
  }, [txId, day, bankId])
  return state
}
