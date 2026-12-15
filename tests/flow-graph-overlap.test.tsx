// @vitest-environment jsdom

import { cleanup, render, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { FlowGraph3D, autoTurn } from '../src/features/flow/FlowGraph3D'
import type { Txn } from '../src/types'

afterEach(cleanup)

const tx = (id: string, from: string, to: string, minute: number, usd: number): Txn =>
  ({ id, from, to, minute, usd, format: 'Wire' } as Txn)

describe('거래 상세 3D 그림 겹침 (성진님 12/15 검수 1번)', () => {
  it('저절로 도는 동안 보낸 · 받은 계좌가 앞뒤로 겹쳐 하나로 보이지 않는다', () => {
    // 두 기준 계좌는 x축 양쪽(±1.1)에 있다. 화면 가로 간격 = 2.2 · |cos(rotY)|
    for (let t = 0; t <= 120_000; t += 250) {
      const rotY = autoTurn(-.3, t)
      expect(Math.abs(Math.cos(rotY))).toBeGreaterThan(.7)
    }
  })

  it('거래 순서 표는 그림과 같은 짧은 계좌 이름을 쓰고, 전체 번호는 마우스를 올리면 보인다', () => {
    const candidate = tx('t1', '70:100428660', '1411:805EA2790', 20, 2226.91)
    const { container } = render(<FlowGraph3D candidate={candidate} transactions={[candidate]} />)
    const row = within(container.querySelector('ol')!).getByRole('button')
    expect(row.textContent).toContain('…8660 → …2790')
    expect(row.textContent).not.toContain('100428660')
    expect(row.querySelector('[title]')?.getAttribute('title')).toContain('70:100428660 → 1411:805EA2790')
  })
})
