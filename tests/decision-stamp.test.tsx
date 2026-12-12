// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { DecisionStamp } from '../src/ui/DecisionStamp'

afterEach(cleanup)

describe('담당자 결정 각인', () => {
  it('결정마다 글자 · 색 톤이 다르고, 빨강은 우선 보고 검토에만 쓴다', () => {
    render(<>
      <DecisionStamp opinion="priority_report" by="담당자A" />
      <DecisionStamp opinion="investigate" />
      <DecisionStamp opinion="exclude" />
    </>)
    expect(screen.getByRole('img', { name: '담당자 결정: 우선 보고 검토 (담당자A)' }).dataset.tone).toBe('risk')
    expect(screen.getByRole('img', { name: '담당자 결정: 추가 조사' }).dataset.tone).toBe('accent')
    expect(screen.getByRole('img', { name: '담당자 결정: 제외' }).dataset.tone).toBe('mute')
  })

  it('저장이 성공했을 때(animate)만 내려앉는 모션을 켠다', () => {
    const { rerender } = render(<DecisionStamp opinion="investigate" />)
    expect(screen.getByRole('img').dataset.animate).toBeUndefined()
    rerender(<DecisionStamp opinion="investigate" animate />)
    expect(screen.getByRole('img').dataset.animate).toBe('true')
  })
})
