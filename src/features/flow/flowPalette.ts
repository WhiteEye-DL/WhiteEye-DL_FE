import type { Theme } from '../../ui/theme'

type Stops = readonly (readonly [number, string])[]
/** 선 한 종류: 색(r, g, b) · 출발 쪽 진하기 · 빛 번짐 크기 · 움직이는 알갱이 색 */
type Line = { rgb: string; from: number; to: number; glow: number; dot: string }
type Badge = { fill: string; stroke: string; text: string }

/**
 * 3D 관계망의 색. 어두운 화면은 빛을 더해 그리고, 밝은 화면은 빛이 흰 바탕에 묻히므로
 * 진한 선 + 흰 테(겹치는 선이 갈라져 보이게) + 옅은 그림자로 그린다. 색의 뜻은 같다.
 */
export interface FlowPalette {
  /** 배경 별. 밝은 화면에서는 얼룩처럼 보여 그리지 않는다 */
  star: string | null
  /** 바닥 동심원 · 방사선: 색과 가장 진한 값, 바깥으로 옅어지는 정도 */
  floor: { rgb: string; ring: number; fade: number; spoke: number }
  /** 멀리 있는 것의 가장 옅은 값 */
  farthest: number
  drop: { main: string; other: string; mainSpot: string; otherSpot: string }
  line: { normal: Line; on: Line; target: Line; casing: string | null }
  badge: { normal: Badge; on: Badge; target: Badge }
  /** 안 보이는 거래 · 계좌(점선 · 물음표) */
  unseen: { line: string; lineOn: string; lineAlpha: number; badgeFill: string; nodeFill: string; nodeAlpha: number; badgeAlpha: number; text: string }
  node: {
    main: Stops; other: Stops; otherOn: Stops
    shadow: string; shadowBlur: number; shadowBlurMain: number; shadowY: number
    strokeMain: string; strokeOther: string; strokeOn: string
    orbit: string; text: string; caption: string
    /** 구 뒤 선이 비치지 않게 먼저 까는 바탕 · 글자 둘레의 흰 테 */
    backing: string | null; halo: string | null
  }
}

const dark: FlowPalette = {
  star: '143, 227, 255',
  floor: { rgb: '63, 184, 220', ring: .32, fade: .12, spoke: .22 },
  farthest: .4,
  drop: { main: '#dff7ff66', other: '#3fb8dc55', mainSpot: '#dff7ff55', otherSpot: '#3fb8dc44' },
  line: {
    normal: { rgb: '63, 184, 220', from: .25, to: .8, glow: 5, dot: '200, 244, 255' },
    on: { rgb: '143, 227, 255', from: .25, to: 1, glow: 12, dot: '200, 244, 255' },
    target: { rgb: '255, 90, 78', from: .25, to: 1, glow: 16, dot: '255, 190, 185' },
    casing: null,
  },
  badge: {
    normal: { fill: '#0b1014e6', stroke: '#3fb8dc', text: '#dff4ff' },
    on: { fill: '#8fe3ff', stroke: '#dff7ff', text: '#071015' },
    target: { fill: '#ff5a4e', stroke: '#ffb3ad', text: '#fff' },
  },
  unseen: {
    line: '#5d6870', lineOn: '#93a0aa', lineAlpha: .45,
    badgeFill: '#0b1014e6', nodeFill: '#070b0e', nodeAlpha: .55, badgeAlpha: .6, text: '#93a0aa',
  },
  node: {
    main: [[0, '#3d7f93'], [.6, '#12303a'], [1, '#081217']],
    other: [[0, '#1d4652'], [1, '#081115']],
    otherOn: [[0, '#2f6c7e'], [1, '#081115']],
    shadow: '#3fb8dc', shadowBlur: 10, shadowBlurMain: 22, shadowY: 0,
    strokeMain: '#dff7ff', strokeOther: '#3fb8dccc', strokeOn: '#8fe3ff',
    orbit: '#8fe3ff88', text: '#eef3f6', caption: '#93a0aa',
    backing: null, halo: null,
  },
}

const light: FlowPalette = {
  star: null,
  floor: { rgb: '11, 122, 156', ring: .5, fade: .16, spoke: .34 },
  farthest: .78,
  drop: { main: '#10171c66', other: '#0b7a9c73', mainSpot: '#10171c33', otherSpot: '#10171c21' },
  line: {
    normal: { rgb: '11, 122, 156', from: .5, to: .95, glow: 0, dot: '4, 92, 122' },
    on: { rgb: '6, 78, 104', from: .7, to: 1, glow: 0, dot: '4, 48, 64' },
    target: { rgb: '208, 52, 42', from: .55, to: 1, glow: 0, dot: '168, 30, 20' },
    casing: '#ffffffe6',
  },
  badge: {
    normal: { fill: '#fffffff5', stroke: '#0b7a9c', text: '#0a4f69' },
    on: { fill: '#064e68', stroke: '#ffffff', text: '#fffffe' },
    target: { fill: '#d0342a', stroke: '#ffffff', text: '#fffffe' },
  },
  unseen: {
    line: '#6d7b85', lineOn: '#3a4750', lineAlpha: .9,
    badgeFill: '#fffffff5', nodeFill: '#f4f7f8', nodeAlpha: 1, badgeAlpha: 1, text: '#3a4750',
  },
  node: {
    main: [[0, '#fffffe'], [.6, '#d3ebf3'], [1, '#93c9db']],
    other: [[0, '#fffffe'], [1, '#dcebf0']],
    otherOn: [[0, '#f2fbff'], [1, '#a9d7e6']],
    shadow: '#10171c47', shadowBlur: 8, shadowBlurMain: 14, shadowY: 4,
    strokeMain: '#0a4f69', strokeOther: '#0b7a9c', strokeOn: '#064e68',
    orbit: '#0a608099', text: '#10171c', caption: '#3a4750',
    backing: '#fffffe', halo: '#ffffffd9',
  },
}

export const flowPalettes: Record<Theme, FlowPalette> = { dark, light }
