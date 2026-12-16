// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

// 서버 재생 조작이 공개 체험 서버에서 거절(403)될 때
const api = vi.hoisted(() => ({ play: vi.fn() }))
vi.mock('../src/api', async (original) => {
  const real = await original<typeof import('../src/api')>()
  const snapshot = { day: '2022-09-09', t: '2022-09-09T00:00:00', processed: 0, speed: 60, playing: false, closed: false, k: 500, model_run_id: 'm', queue_top: [], rule_outside_recent: [], n_rule_outside: 0 }
  return {
    ...real,
    getDays: vi.fn(async () => ['2022-09-09']),
    getReplayState: vi.fn(async () => snapshot),
    play: api.play,
  }
})
vi.mock('../src/store/replay', () => ({
  connect: () => () => undefined,
  useReplay: () => ({ connected: true, state: { day: '2022-09-09', t: '2022-09-09T00:00:00', processed: 0, speed: 60, playing: false, closed: false, k: 500, model_run_id: 'm', queue_top: [], rule_outside_recent: [], n_rule_outside: 0 } }),
}))

const { ApiError } = await import('../src/api')
const { useLiveReplay } = await import('../src/features/flow/useLiveReplay')

afterEach(cleanup)

describe('공개 체험 서버 재생 거절', () => {
  it('403이면 오류 문구 대신 refused를 켜고, clearRefused로 끈다', async () => {
    api.play.mockRejectedValue(new ApiError(403, '공개 체험 서버에서는 재생을 발표자만 조작해요'))
    const { result } = renderHook(() => useLiveReplay())
    await waitFor(() => expect(result.current.available).toBe(true))
    await act(async () => { result.current.controls!.setPlaying(true) })
    await waitFor(() => expect(result.current.refused).toBe(true))
    expect(result.current.controls!.note).toBeNull()
    act(() => result.current.clearRefused())
    expect(result.current.refused).toBe(false)
  })

  it('다른 오류는 지금처럼 문구로 알린다', async () => {
    api.play.mockRejectedValue(new ApiError(500, '서버 오류'))
    const { result } = renderHook(() => useLiveReplay())
    await waitFor(() => expect(result.current.available).toBe(true))
    await act(async () => { result.current.controls!.setPlaying(true) })
    await waitFor(() => expect(result.current.controls!.note).toContain('재생 조작에 실패했어요'))
    expect(result.current.refused).toBe(false)
  })
})
