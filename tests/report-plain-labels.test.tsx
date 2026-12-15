// @vitest-environment jsdom

import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { lawLabel, plainAccounts } from '../src/ui/plainText'
import { ReportPage } from '../src/features/report/ReportPage'

afterEach(cleanup)

describe('검토·보고 화면 표기 (성진님 12/15 검수 3번)', () => {
  it('계좌 「은행:계좌」는 「계좌(은행)」로 풀어 쓰고, 시각은 그대로 둔다', () => {
    expect(plainAccounts('11:8000A1 → 22:8000B2')).toBe('8000A1(11번 은행) → 8000B2(22번 은행)')
    expect(plainAccounts('70:100428660 계좌에서 13:05에')).toBe('100428660(70번 은행) 계좌에서 13:05에')
    expect(plainAccounts('거래 90 (09:40)')).toBe('거래 90 (09:40)')
  })

  it('법령 조각 ID는 법 이름 · 조 · 제목으로 보이고, 모르는 ID는 그대로 둔다', () => {
    expect(lawLabel('FTRA_Act-제4조-1')).toBe('특정금융정보법 제4조(불법재산 등으로 의심되는 거래의 보고 등)')
    expect(lawLabel('FTRA_Rep-제4조-1')).toContain('보고 및 감독규정 제4조')
    expect(lawLabel('NO_SUCH-제1조-1')).toBe('NO_SUCH-제1조-1')
  })

  it('접힌 「상세 정보」 밖에는 TX 번호 · 은행:계좌 · 법령 ID가 보이지 않는다', () => {
    const { container } = render(<ReportPage focusCaseId={null} onBackToDesk={() => {}} />)
    const visible = container.cloneNode(true) as HTMLElement
    visible.querySelectorAll('details').forEach((d) => d.remove())
    const text = visible.textContent ?? ''
    expect(text).not.toMatch(/TX\d+/)
    expect(text).not.toMatch(/\b\d{1,4}:[0-9A-Za-z]{5,}/)
    expect(text).not.toMatch(/[A-Z_]+-제\d+조-\d+/)
    expect(text).toContain('특정금융정보법 제4조')
  })
})
