/// <reference types="node" />
// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { readFileSync, readdirSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Shell } from '../src/app/Shell'
import { DAYS } from '../src/data/sample'
import { FlowGraph3D } from '../src/features/flow/FlowGraph3D'
import { setTheme } from '../src/ui/theme'

const KEY = 'whiteeye.theme'

function openShell(screenName: 'flow' | 'today' | 'ops' = 'flow') {
  const view = render(<Shell screen={screenName} reviewDay="2022-09-07">본문</Shell>)
  return { ...view, root: view.container.querySelector('.whiteeye-dark') as HTMLElement }
}

beforeEach(() => { window.localStorage.clear(); act(() => setTheme('dark')); window.localStorage.clear() })
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('어두운 / 밝은 화면 전환', () => {
  it('처음 열면 어두운 화면이다', () => {
    expect(openShell().root.dataset.theme).toBe('dark')
  })

  it.each(['flow', 'today', 'ops'] as const)('%s 화면에도 이름표가 있는 전환 버튼이 있고, 누르면 밝은 화면으로 바뀌고 다시 누르면 돌아온다', (name) => {
    const { root } = openShell(name)
    fireEvent.click(screen.getByRole('button', { name: '밝은 화면으로 바꾸기' }))
    expect(root.dataset.theme).toBe('light')
    fireEvent.click(screen.getByRole('button', { name: '어두운 화면으로 바꾸기' }))
    expect(root.dataset.theme).toBe('dark')
  })

  it('고른 화면을 브라우저에 기억해 새로 열어도 그대로다', async () => {
    openShell()
    fireEvent.click(screen.getByRole('button', { name: '밝은 화면으로 바꾸기' }))
    expect(window.localStorage.getItem(KEY)).toBe('light')
    vi.resetModules()
    const fresh = await import('../src/ui/theme')
    expect(fresh.getTheme()).toBe('light')
  })

  it('기억된 값이 이상하면 어두운 화면으로 연다', async () => {
    window.localStorage.setItem(KEY, 'purple')
    vi.resetModules()
    expect((await import('../src/ui/theme')).getTheme()).toBe('dark')
  })

  it('브라우저가 저장을 막아도 이번 화면에서는 바뀐다', () => {
    const { root } = openShell()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('막힘') })
    fireEvent.click(screen.getByRole('button', { name: '밝은 화면으로 바꾸기' }))
    expect(root.dataset.theme).toBe('light')
  })
})

describe('3D 관계망의 화면 전환', () => {
  it('켜 둔 채로 바꾸면 다음 그림부터 색이 바뀌고, 그리기 예약은 하나만 남는다', () => {
    const colors: string[] = []
    const gradient = { addColorStop: (_: number, color: string) => { colors.push(color) } }
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (_, key) => (String(key).startsWith('create') ? () => gradient : () => undefined),
      set: (_, key, value) => {
        if (/Style|shadowColor/.test(String(key)) && typeof value === 'string') colors.push(value)
        return true
      },
    })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never)
    const frames = new Map<number, FrameRequestCallback>()
    let next = 0
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => { frames.set(++next, run); return next })
    vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id) })
    const paint = () => {
      colors.length = 0
      const due = [...frames.values()]
      frames.clear()
      due.forEach((run) => run(0))
      return new Set(colors)
    }

    const entry = DAYS[0].cases.find((item) => item.evidence.length > 0)!
    const view = render(<FlowGraph3D candidate={entry.candidate} transactions={[entry.candidate, ...entry.evidence]} />)
    const dark = paint()
    act(() => setTheme('light'))
    expect(frames.size).toBe(1)
    const light = paint()
    expect(dark.size).toBeGreaterThan(5)
    expect([...light].filter((color) => dark.has(color) && !/^#fff/.test(color))).toEqual([])
    view.unmount()
    expect(frames.size).toBe(0)
  })
})

describe('색 토큰', () => {
  it('화면별 CSS에는 색을 직접 쓰지 않고 토큰만 쓴다(빨간 · 청록 바탕 위 흰 글자와 가림막만 예외)', () => {
    // 토큰을 정하는 파일과, 아무 화면도 쓰지 않는 옛 눈 표시(WhiteEye)는 뺀다
    const files = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.css') && !/tokens\.css$|WhiteEye\.module/.test(file))
    expect(files.length).toBeGreaterThan(15)
    const found = files.flatMap((file) => readFileSync('src/' + file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('\n')
      .filter((line) => /#[0-9a-f]{3,8}\b/i.test(line.replace(/mask-image:[^;]*/g, '').replace(/(color|fill): #fff;/g, '')))
      .map((line) => file + ': ' + line.trim()))
    expect(found).toEqual([])
  })
})
