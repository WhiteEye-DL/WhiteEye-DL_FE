// 메뉴: 담당자 업무 화면을 위에, 연구 결과 · 사례 비교는 아래 「연구 참고」로(화면은 그대로)
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { Shell } from '../src/app/Shell'

async function mount(screen: 'flow' | 'results') {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  await act(async () => root.render(<Shell screen={screen} reviewDay="2022-09-07">본문</Shell>))
  return { host, done: async () => { await act(async () => root.unmount()); host.remove() } }
}

describe('메뉴 묶음', () => {
  it('업무 화면 4개가 먼저, 연구 결과 · 사례 비교는 「연구 참고」 묶음 안에 있다', async () => {
    const { host, done } = await mount('flow')
    const names = [...host.querySelectorAll('nav a')].map((a) => a.textContent)
    expect(names.slice(0, 4)).toEqual(['거래 흐름', '오늘 검토', '검토·보고', '운영 상태'])
    const research = host.querySelector('[role="group"][aria-label="연구 참고"]')
    expect([...research!.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['연구 결과', '사례 비교'])
    expect(names.indexOf('연구 결과')).toBeGreaterThan(names.indexOf('운영 상태'))
    await done()
  })

  it('연구 화면도 주소로 그대로 열리고 메뉴에 현재 화면으로 표시된다', async () => {
    const { host, done } = await mount('results')
    expect(host.querySelector('a[aria-current="page"]')?.textContent).toBe('연구 결과')
    expect(host.querySelector('a[aria-current="page"]')?.getAttribute('href')).toBe('#/results')
    await done()
  })
})
