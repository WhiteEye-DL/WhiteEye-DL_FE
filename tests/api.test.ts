import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, getDays, postReview } from '../src/api'

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('VITE_API_BASE_URL', '')
})

afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('모니터링 API 설정', () => {
  it('주소를 설정하지 않으면 같은 출처의 /api를 사용한다', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(['2022-09-09']))

    await expect(getDays()).resolves.toEqual(['2022-09-09'])
    expect(fetchMock).toHaveBeenCalledWith('/api/days', expect.any(Object))
  })

  it('배포 주소의 경로를 유지하고 끝의 슬래시를 정리한다', async () => {
    vi.stubEnv('VITE_API_BASE_URL', ' https://be.example.test/monitoring/api/ ')
    fetchMock.mockResolvedValueOnce(Response.json([]))

    await getDays()
    expect(fetchMock).toHaveBeenCalledWith('https://be.example.test/monitoring/api/days', expect.any(Object))
  })
})

describe('FastAPI 오류 메시지', () => {
  it('422의 필드 오류를 원본 detail과 함께 전달한다', async () => {
    const detail = [{ loc: ['body', 'reason'], msg: '사유를 입력해 주세요' }, { msg: '의견 값이 올바르지 않습니다' }]
    fetchMock.mockResolvedValueOnce(Response.json({ detail }, { status: 422 }))

    await expect(postReview({ tx_id: '100', opinion: 'investigate', reason: '' })).rejects.toMatchObject({
      status: 422,
      detail,
      message: '사유를 입력해 주세요, 의견 값이 올바르지 않습니다',
    })
  })

  it('문자열 메시지를 유지하고 사용할 메시지가 없으면 상태 코드를 표시한다', () => {
    expect(new ApiError(404, '거래 없음').message).toBe('거래 없음')
    expect(new ApiError(422, [null, { msg: 123 }, { msg: ' ' }]).message).toBe('서버 요청에 실패했습니다 (HTTP 422).')
  })
})
