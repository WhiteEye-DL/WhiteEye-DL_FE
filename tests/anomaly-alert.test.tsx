// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DAYS, usd } from '../src/data/sample'
import { AnomalyAlert } from '../src/features/flow/AnomalyAlert'
import { useAlertModalSetting } from '../src/features/flow/useAlertModalSetting'

afterEach(() => { cleanup(); window.localStorage.clear() })

describe('이상거래 경고 창', () => {
  const entry = DAYS[0].cases.find((item) => item.rule_hits.length === 0) ?? DAYS[0].cases[0]

  it('AI만 찾은 거래의 금액과 세 가지 선택지를 보여 주고, 고른 동작을 부른다', () => {
    const onDetail = vi.fn()
    const onContinue = vi.fn()
    render(<AnomalyAlert entry={entry} others={2} onDetail={onDetail} onReview={vi.fn()} onContinue={onContinue} onDismiss={vi.fn()} />)
    const dialog = screen.getByRole('alertdialog', { name: '모의 규칙에 안 걸린 검토 대상' })
    expect(dialog.textContent).toContain(usd(entry.candidate.usd))
    expect(dialog.textContent).toContain('2건 더')
    fireEvent.click(screen.getByRole('button', { name: '거래 상세 보기' }))
    fireEvent.click(screen.getByRole('button', { name: '계속 재생' }))
    expect(onDetail).toHaveBeenCalledOnce()
    expect(onContinue).toHaveBeenCalledOnce()
  })

  it('멈춤 경고는 기본 끔이고(재생을 멈추지 않음), 켜면 브라우저에 저장돼 다시 열어도 켜져 있다', () => {
    const first = renderHook(() => useAlertModalSetting())
    expect(first.result.current[0]).toBe(false)
    act(() => first.result.current[1]())
    expect(first.result.current[0]).toBe(true)
    first.unmount()
    const again = renderHook(() => useAlertModalSetting())
    expect(again.result.current[0]).toBe(true)
  })
})
