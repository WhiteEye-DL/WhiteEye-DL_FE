// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ModelCard as Card } from '../src/api'
import { ModelCard } from '../src/features/live/ModelCard'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const card = (extra: Partial<Card> = {}): Card => ({
  model_run_id: 'm1', model: 'lgbm', train_period: null, data_version: 'HI-Small-v1', val_metrics: { AP: 0.3420982, 'R@500_daily': 0.3243 },
  created_at: '2026-12-09T00:29:50+09:00', commit: 'bcb6318', ...extra,
})
const be = (cards: Card[] | null) => vi.stubGlobal('fetch', vi.fn(async () => (cards ? Response.json(cards) : new Response('', { status: 500 }))))
const value = (term: string) => screen.getByText(term).nextElementSibling?.textContent

describe('모델 카드', () => {
  it('이 목록의 점수를 낸 모델 카드만 보여 준다', async () => {
    be([card({ model_run_id: 'other', model: '다른 모델' }), card()])
    render(<ModelCard modelRunId="m1" />)
    expect(await screen.findByText('lgbm')).toBeTruthy()
    expect(screen.queryByText('다른 모델')).toBeNull()
    expect(value('모델 버전 이름')).toBe('m1')
    expect(value('검증 지표')).toBe('AP 0.342 · R@500_daily 0.324')
  })

  it('전체 시야 점수는 「참고 · 기존 전체 시야」로, 은행 시야 예비 점수는 「예비」로 표시한다', async () => {
    be([card({ scenario: 'C-ref', status: 'reference', view_bank: null })])
    render(<ModelCard modelRunId="m1" />)
    expect(await screen.findByText('참고')).toBeTruthy()
    expect(value('조건')).toBe('C-ref · 기존 전체 시야')
    expect(value('관측 범위')).toBe('전체 은행')
    cleanup()
    be([card({ scenario: 'A', status: 'preliminary', view_bank: '070', note: '최종 모델 아님' })])
    render(<ModelCard modelRunId="m1" />)
    expect(await screen.findByText('예비')).toBeTruthy()
    expect(value('관측 범위')).toBe('070 은행')
    expect(screen.getByText('최종 모델 아님')).toBeTruthy()
  })

  it('카드에 없는 값은 추측하지 않고 「적혀 있지 않음」', async () => {
    be([card({ val_metrics: {} })])
    render(<ModelCard modelRunId="m1" />)
    expect(await screen.findByText('상태 적혀 있지 않음')).toBeTruthy()
    for (const term of ['조건', '관측 범위', '학습 기간', '검증 지표']) expect(value(term)).toBe('적혀 있지 않음')
  })

  it('카드가 없거나 읽지 못하면 모델 ID와 이유를 보여 준다', async () => {
    be([card({ model_run_id: 'other' })])
    render(<ModelCard modelRunId="m1" />)
    expect(await screen.findByText(/모델 카드가 없어요/)).toBeTruthy()
    expect(screen.getByText('m1')).toBeTruthy()
    cleanup()
    be(null)
    render(<ModelCard modelRunId="m1" />)
    expect(await screen.findByText(/모델 카드를 읽지 못했어요/)).toBeTruthy()
  })
})
