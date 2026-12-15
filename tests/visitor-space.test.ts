// @vitest-environment jsdom
// 공개 체험: 브라우저마다 방문자 ID를 붙여 의견 · 보고서를 나누고, 발표자만 키로 재생을 조작한다(BE WHITEEYE_PUBLIC_DEMO).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDays, play } from '../src/api'
import { capturePresenterKey, presenterKey, visitorId } from '../src/app/identity'

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.stubGlobal('fetch', fetchMock)
  window.history.replaceState(null, '', '/')
})

afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllGlobals()
})

function sentHeaders(call = 0): Headers {
  return new Headers(fetchMock.mock.calls[call][1]?.headers)
}

describe('방문자 ID', () => {
  it('브라우저마다 한 번 만들고 다시 열어도 같다', () => {
    const first = visitorId()
    expect(first).toMatch(/^[A-Za-z0-9_-]{16,64}$/)
    expect(visitorId()).toBe(first)
    expect(localStorage.getItem('whiteeye.visitor')).toBe(first)
  })

  it('저장된 값이 형식에 맞지 않으면 새로 만든다', () => {
    localStorage.setItem('whiteeye.visitor', '짧음')
    expect(visitorId()).toMatch(/^[A-Za-z0-9_-]{16,64}$/)
  })

  it('모든 API 요청에 방문자 ID를 붙인다', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(['2022-09-07']))
    await getDays()
    expect(sentHeaders().get('X-WhiteEye-Visitor')).toBe(visitorId())
    expect(sentHeaders().get('X-WhiteEye-Admin-Token')).toBeNull()
  })
})

describe('발표자 키', () => {
  it('주소의 presenter 값을 이 탭에 저장하고 주소창에서 지운다', () => {
    window.history.replaceState(null, '', '/#/flow?day=2022-09-07&presenter=s3cret')
    capturePresenterKey()
    expect(presenterKey()).toBe('s3cret')
    expect(window.location.hash).toBe('#/flow?day=2022-09-07')
    expect(localStorage.getItem('whiteeye.presenterKey')).toBeNull()   // 다른 탭 · 다음 방문에 남지 않게
  })

  it('?presenter=off로 지운다', () => {
    sessionStorage.setItem('whiteeye.presenterKey', 's3cret')
    window.history.replaceState(null, '', '/?presenter=off#/flow')
    capturePresenterKey()
    expect(presenterKey()).toBeNull()
    expect(window.location.search).toBe('')
    expect(window.location.hash).toBe('#/flow')
  })

  it('키가 있으면 요청에 같이 붙고, JSON 헤더도 그대로 둔다', async () => {
    sessionStorage.setItem('whiteeye.presenterKey', 's3cret')
    fetchMock.mockResolvedValueOnce(Response.json({ type: 'snapshot' }))
    await play()
    expect(sentHeaders().get('X-WhiteEye-Admin-Token')).toBe('s3cret')
    expect(fetchMock.mock.calls[0][1]?.method).toBe('POST')
  })

  it('발표자가 아니면 재생 조작이 막힌 이유를 그대로 보여 준다', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(
      { detail: '공개 체험 서버에서는 재생을 발표자만 조작해요 — 의견 · 보고서는 내 브라우저에만 저장돼요' }, { status: 403 }))
    await expect(play()).rejects.toThrow('재생을 발표자만 조작해요')
  })
})
