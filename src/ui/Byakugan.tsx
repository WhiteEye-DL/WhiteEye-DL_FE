import { useId } from 'react'

/**
 * 레이더 가운데의 흰 눈. 동공 없이 옅은 보랏빛 홍채 테만 있는 눈으로,
 * 로고 까마귀처럼 바깥 눈꼬리가 살짝 올라간 아몬드 모양에 윗눈꺼풀 선을 굵게 둔다.
 */
const LID = 'M6 33C28 9 86 7 114 27C92 49 32 55 6 33Z'
const UPPER = 'M5 33.5C28 9 86 7 114.5 27'
const LOWER = 'M114 27C92 49 32 55 6 33'

export function Byakugan({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  const url = (name: string) => `url(#${id}${name})`
  return (
    <svg className={className} viewBox="0 0 120 60" aria-hidden="true">
      <defs>
        <linearGradient id={id + 's'} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c9c6dc" />
          <stop offset=".42" stopColor="#f7f7fc" />
          <stop offset="1" stopColor="#e6e8f2" />
        </linearGradient>
        <radialGradient id={id + 'i'} cx=".5" cy=".46" r=".5">
          <stop offset="0" stopColor="#fbfaff" />
          <stop offset=".55" stopColor="#ebe7f8" />
          <stop offset=".82" stopColor="#c7c0e2" />
          <stop offset="1" stopColor="#9e97c6" />
        </radialGradient>
        <linearGradient id={id + 'l'} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1a1830" stopOpacity=".7" />
          <stop offset="1" stopColor="#1a1830" stopOpacity="0" />
        </linearGradient>
        <filter id={id + 'g'} x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="4" /></filter>
        <clipPath id={id + 'c'}><path d={LID} /></clipPath>
      </defs>

      {/* 바깥 빛 */}
      <path d={LID} fill="#bfefff" opacity=".35" filter={url('g')} />
      {/* 흰자 */}
      <path d={LID} fill={url('s')} />
      <g clipPath={url('c')}>
        {/* 홍채 — 동공 없이 테만 */}
        <circle cx="60" cy="30" r="17" fill={url('i')} />
        <circle cx="60" cy="30" r="17" fill="none" stroke="#8f88bb" strokeWidth="1.1" opacity=".75" />
        <circle cx="60" cy="30" r="9.5" fill="none" stroke="#d3cdec" strokeWidth=".8" opacity=".7" />
        {/* 윗눈꺼풀 그늘 */}
        <path d="M0 0H120V26C90 10 34 10 0 30Z" fill={url('l')} />
      </g>
      {/* 눈꺼풀 선: 위는 굵게, 아래는 가늘게, 바깥 눈꼬리는 살짝 뻗게 */}
      <path d={UPPER} fill="none" stroke="#04050a" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M113 27.4L119 22.5" fill="none" stroke="#04050a" strokeWidth="2.4" strokeLinecap="round" />
      <path d={LOWER} fill="none" stroke="#0b0c14" strokeWidth="1.2" opacity=".85" />
      {/* 반사광 */}
      <ellipse cx="68" cy="22.5" rx="4.2" ry="2.6" transform="rotate(-14 68 22.5)" fill="#fff" />
      <circle cx="52.5" cy="37" r="1.3" fill="#fff" opacity=".75" />
    </svg>
  )
}
