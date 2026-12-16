// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { OpsPage } from '../src/features/ops/OpsPage'
import { AlertResponse, groupAlerts } from '../src/features/ops/IncidentResponse'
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
      expect(document.querySelector('button[title="경보 규칙 ' + alert.rule + '"]')).toBeTruthy()
    }
    expect(screen.getAllByText('Kafka에 쌓인 메시지').length).toBeGreaterThan(0)
    expect(screen.getAllByText('의견 저장 시간').length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: '파이프라인' })).toBeTruthy()
    expect(screen.getByText('transactions')).toBeTruthy()
  })

  it('진행 중 경보는 runbook 대응 절차가 펼쳐져 있고, 다른 경보를 누르면 그 절차로 바뀐다', () => {
    render(<OpsPage />)
    const active = screen.getByRole('button', { expanded: true })
    expect(active.getAttribute('title')).toContain('WhiteEyeFreshnessBurnFast')
    expect(active.textContent).not.toContain('WhiteEyeFreshnessBurnFast')
    expect(screen.getByText('먼저 볼 것')).toBeTruthy()
    expect(screen.getByRole('link', { name: /대응 절차 전체 보기/ }).getAttribute('href')).toContain('#whiteeyefreshnessburnfast')

    fireEvent.click(screen.getByRole('button', { name: /목록 밖 규칙 경보 미검토/ }))
    expect(screen.getByRole('button', { expanded: true }).getAttribute('title')).toContain('WhiteEyeRuleOutsideUnreviewed')
    expect(screen.getByText(/업무 알림이에요/)).toBeTruthy()
    // 조치가 한 단계면 「1.」 번호 없이 문장으로
    const panel = document.getElementById('runbook-WhiteEyeRuleOutsideUnreviewed')!
    expect(panel.querySelector('ol')).toBeNull()
    expect(panel.textContent).toContain('「목록 밖 규칙 경보」 탭')
    expect(panel.textContent).not.toContain('보조 탭')
  })

  it('최근 장애 기록에 scorer 중단 실험의 복구 시간과 정합성 결과를 보여 준다', () => {
    render(<OpsPage />)
    expect(screen.getByRole('heading', { name: '최근 장애 기록' })).toBeTruthy()
    expect(screen.getByText('76.8초')).toBeTruthy()
    expect(screen.getByText('11.0초')).toBeTruthy()
    expect(screen.getByRole('link', { name: /회고 전체 보기/ }).getAttribute('href')).toContain('postmortem_scorer.md')
  })
})

describe('같은 규칙 경보 묶기', () => {
  afterEach(cleanup)
  const twoDays = [
    { time: '10:04', title: '2022-09-07 마감 목록 미검토 500건', rule: 'WhiteEyePendingAfterClose', active: true },
    { time: '10:04', title: '2022-09-08 마감 목록 미검토 500건', rule: 'WhiteEyePendingAfterClose', active: true },
  ]

  it('날짜만 다른 같은 규칙은 한 줄로 묶고 날짜별로 아래에 보여 준다', () => {
    expect(groupAlerts(twoDays)).toHaveLength(1)
    render(<AlertResponse alerts={twoDays} />)
    const rows = screen.getAllByRole('button', { expanded: true })
    expect(rows).toHaveLength(1)
    expect(rows[0].textContent).toContain('마감 목록에 미검토 거래가 남음')
    expect(rows[0].textContent).toContain('2건')
    const days = screen.getByRole('list', { name: /날짜별/ })
    expect(days.textContent).toContain('2022-09-07 마감 목록 미검토 500건')
    expect(days.textContent).toContain('2022-09-08 마감 목록 미검토 500건')
    // 대응 절차는 하나만 펼쳐진다
    expect(document.querySelectorAll('[id="runbook-WhiteEyePendingAfterClose"]')).toHaveLength(1)
    fireEvent.click(rows[0])
    expect(screen.queryAllByRole('button', { expanded: true })).toHaveLength(0)
  })

  it('울리지 않는 규칙 이름을 아래에 적어 빈 칸을 남기지 않는다', () => {
    render(<AlertResponse alerts={twoDays} />)
    expect(screen.getByText(/울리지 않는 규칙 5개/)).toBeTruthy()
  })
})
