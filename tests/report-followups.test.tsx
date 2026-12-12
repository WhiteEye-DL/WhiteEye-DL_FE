// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const putReport = vi.fn()
const getTxReport = vi.fn()
const getReportVersions = vi.fn()
vi.mock('../src/api', async (original) => {
  const real = await original<typeof import('../src/api')>()
  return { ...real, putReport: (...a: unknown[]) => putReport(...a), getTxReport: (...a: unknown[]) => getTxReport(...a), getReportVersions: (...a: unknown[]) => getReportVersions(...a) }
})

const { ApiError } = await import('../src/api')
const { ReportConflictError, assistSourceLabel, splitCitations, useLiveReport } = await import('../src/features/live/liveReport')
const { LAW_KB_META } = await import('../src/data/reviewReports')

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('분석 의견 생성 방식 표시', () => {
  it('stored는 「저장본」, template은 「기본 템플릿」으로 보여 준다', () => {
    expect(assistSourceLabel('stored')).toBe('저장본')
    expect(assistSourceLabel('template')).toBe('기본 템플릿')
    expect(assistSourceLabel(undefined)).toBeNull()
  })
})

describe('인용 국내 / 해외 분류', () => {
  it('화면 표에 없는 국내 조각(FTRA_ …)은 국내로 두고, foreign_ref로 확인된 것만 해외로 보낸다', () => {
    const foreignId = Object.keys(LAW_KB_META).find((id) => LAW_KB_META[id].kind === 'foreign_ref')!
    const { domestic, foreign } = splitCitations(
      [{ doc_id: 'FTRA_Act-제4조-2' }, { doc_id: 'AML_CFT-제76조-1' }, { doc_id: foreignId }],
      (id) => LAW_KB_META[id]?.kind,
    )
    expect(domestic.map((c) => c.doc_id)).toEqual(['FTRA_Act-제4조-2', 'AML_CFT-제76조-1'])
    expect(foreign.map((c) => c.doc_id)).toEqual([foreignId])
  })
})

describe('보고서 저장 409', () => {
  const version = (v: number) => ({ report_id: 'R1', version: v, tx_id: '55' })

  it('다른 사람이 먼저 저장했으면 버전을 다시 읽고, 다음 저장은 최신 버전 위에 간다', async () => {
    getTxReport.mockResolvedValue(version(1))
    getReportVersions.mockResolvedValueOnce([version(1)])
    const { result } = renderHook(() => useLiveReport('55'))
    await waitFor(() => expect(result.current.versions).toHaveLength(1))

    // 그사이 누가 v2를 저장함 → 우리 저장(base 1)은 409
    putReport.mockRejectedValueOnce(new ApiError(409, 'conflict'))
    getReportVersions.mockResolvedValueOnce([version(1), version(2)])
    let caught: unknown
    await act(async () => { await result.current.save({ author: '담당자', status: 'revised' }).catch((e) => { caught = e }) })
    expect(caught).toBeInstanceOf(ReportConflictError)
    expect(result.current.versions).toHaveLength(2)

    putReport.mockResolvedValueOnce(version(3))
    getReportVersions.mockResolvedValueOnce([version(1), version(2), version(3)])
    await act(async () => { await result.current.save({ author: '담당자', status: 'revised' }) })
    expect(putReport.mock.calls[1][1]).toMatchObject({ base_version: 2 })
  })
})
