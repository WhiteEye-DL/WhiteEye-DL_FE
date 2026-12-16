import { useEffect, useState } from 'react'
import { getResearchMetrics, getResearchRuns, type ResearchMetric, type ResearchRun, type ResearchScenario, type ResearchStatus } from '../../api'
import { scenariosFor, seedOf, STATUS_LABEL } from './research'

/**
 * 모델별 결과 요약(S1) 값. 받은 값의 자리수만 맞추고 새로 계산하지 않는다.
 * null은 0이 아니라 N/A이고, 모델은 이름 순으로 둔다(성적 순으로 두면 예비 결과가 순위처럼 읽힌다).
 */
export type SummaryRow = {
  key: string
  scenario: ResearchScenario
  label: string
  model: string | null
  found: string
  positives: string | null
  recall: string
  precision: string
  ap: string
  status: string
  state: ResearchStatus | 'none'
}

const NA = 'N/A'
const count = (value: number | null | undefined) => (value == null ? NA : value.toLocaleString('en-US') + '건')
export const percent = (value: number | null | undefined) => (value == null ? NA : (value * 100).toFixed(2) + '%')

const byModel = (a: ResearchRun, b: ResearchRun) => a.model_id.localeCompare(b.model_id) || a.run_id.localeCompare(b.run_id)

export function summaryRows(runs: readonly ResearchRun[], metrics: readonly ResearchMetric[], day: string, k: number): SummaryRow[] {
  return scenariosFor(runs).flatMap(({ key: scenario, label }): SummaryRow[] => {
    const empty = { scenario, label, found: NA, positives: null, recall: NA, precision: NA, ap: NA }
    const own = runs.filter((run) => run.scenario === scenario).sort(byModel)
    if (!own.length) return [{ ...empty, key: scenario, model: null, status: STATUS_LABEL.not_run, state: 'not_run' }]
    return own.map((run) => {
      const base = { ...empty, key: run.run_id, model: run.model_id }
      const row = metrics.find((m) => m.run_id === run.run_id && m.day === day && m.k === k)
      if (run.status === 'not_run' || row?.status === 'not_run') return { ...base, status: STATUS_LABEL.not_run, state: 'not_run' }
      if (!row) return { ...base, status: '결과 없음', state: 'none' }
      return {
        ...base,
        found: count(row.n_tp),
        positives: row.n_positives == null ? null : count(row.n_positives),
        recall: percent(row.recall_at_k),
        precision: percent(row.precision_at_k),
        ap: row.ap == null ? NA : row.ap.toFixed(4),
        status: STATUS_LABEL[row.status],
        state: row.status,
      }
    })
  })
}

/**
 * 모델별 시드 평균 AP — 발표 결과표와 같은 방식(시드마다 그 기간 AP를 구한 뒤 같은 비중으로 평균).
 * 이 화면에서 새로 계산하는 값은 이것 하나이고, 시드별 묶음이 두 개 이상 · 모두 AP가 있을 때만 낸다.
 */
export function seedMeanAp(runs: readonly ResearchRun[], metrics: readonly ResearchMetric[], modelId: string, day: string): { ap: string; seeds: number } | null {
  const own = runs.filter((run) => run.model_id === modelId && seedOf(run) !== null && run.status !== 'not_run')
  if (own.length < 2) return null
  const aps = own.map((run) => metrics.find((m) => m.run_id === run.run_id && m.day === day && m.status !== 'not_run')?.ap ?? null)
  if (aps.some((ap) => ap == null)) return null
  return { ap: ((aps as number[]).reduce((a, b) => a + b, 0) / aps.length).toFixed(4), seeds: aps.length }
}

export const kOptions = (metrics: readonly ResearchMetric[]) => [...new Set(metrics.map((m) => m.k))].sort((a, b) => a - b)

/** 합계(all)를 맨 앞에, 나머지는 날짜 순 */
export const dayOptions = (metrics: readonly ResearchMetric[]) =>
  [...new Set(metrics.map((m) => m.day))].sort((a, b) => Number(b === 'all') - Number(a === 'all') || a.localeCompare(b))

export type ResearchSummary =
  | { source: 'loading' }
  | { source: 'api'; runs: ResearchRun[]; metrics: ResearchMetric[] }
  /** failed: BE를 읽지 못해 실행 여부를 모름(결과 파일이 비어 있는 것과 구분) */
  | { source: 'unavailable'; reason: string; failed: boolean }

export function useResearchSummary(bankId: string): ResearchSummary {
  const [state, setState] = useState<ResearchSummary>({ source: 'loading' })
  useEffect(() => {
    const controller = new AbortController()
    setState({ source: 'loading' })
    Promise.all([
      getResearchRuns({ bank_id: bankId }, controller.signal),
      getResearchMetrics({ bank_id: bankId }, controller.signal),
    ])
      .then(([runs, metrics]) => {
        if (controller.signal.aborted) return
        setState(runs.length
          ? { source: 'api', runs, metrics }
          : { source: 'unavailable', reason: 'BE에 연구 결과 파일이 아직 없어요', failed: false })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setState({ source: 'unavailable', reason: `연구 결과 API를 읽지 못했어요 (${error instanceof Error ? error.message : '연결 실패'})`, failed: true })
      })
    return () => controller.abort()
  }, [bankId])
  return state
}
