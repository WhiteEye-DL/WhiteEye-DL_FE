// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'
import { REPORT_TOP_N, outsideReportScope } from '../src/features/report/reportScope'

describe('검토·보고는 서버 목록 상위 20건만', () => {
  it('서버 목록은 20위까지 범위 안, 21위부터 범위 밖', () => {
    expect(REPORT_TOP_N).toBe(20)
    expect(outsideReportScope(1, 'api')).toBe(false)
    expect(outsideReportScope(20, 'api')).toBe(false)
    expect(outsideReportScope(21, 'api')).toBe(true)
    expect(outsideReportScope(500, 'api')).toBe(true)
  })

  it('시연 데이터는 순위와 상관없이 그대로 연다', () => {
    expect(outsideReportScope(100, 'sample')).toBe(false)
  })
})
