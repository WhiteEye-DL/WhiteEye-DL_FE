// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { OpsPage } from '../src/features/ops/OpsPage'
import { demoOpsSource } from '../src/features/ops/opsSource'

afterEach(cleanup)

describe('운영 상태', () => {
  it('시연 지표로 SLO · 정합성 · lag · p95 · 경보를 그린다', () => {
    render(<OpsPage />)
    const snapshot = demoOpsSource.snapshot({ playing: true, speed: 10, minute: 571 })
    const active = snapshot.alerts.filter((alert) => alert.active)

    expect(screen.getByRole('heading', { name: '운영 상태' })).toBeTruthy()
    expect(screen.getByText('경보 ' + active.length + '건 진행 중')).toBeTruthy()
    for (const alert of snapshot.alerts) {
      expect(screen.getByText(alert.title)).toBeTruthy()
      expect(screen.getByText((text) => text.includes(alert.rule))).toBeTruthy()
    }
    expect(screen.getAllByText('Kafka 소비 그룹 lag').length).toBeGreaterThan(0)
    expect(screen.getAllByText('의견 저장 p95').length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: '파이프라인' })).toBeTruthy()
    expect(screen.getByText('transactions')).toBeTruthy()
  })
})
