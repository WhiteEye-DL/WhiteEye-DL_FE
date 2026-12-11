import { useId } from 'react'

/** 로고 까마귀의 눈 모양을 그대로 쓴 백안. 핏줄 없이 흰자 · 홍채 테 · 눈꺼풀 그늘 · 반사광만 그린다. */
const EYE = 'M143.5 72.5C148 63.2 160 61.6 168.5 68.2C163 77.6 150.5 79.8 143.5 72.5Z'

export function Byakugan({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg className={className} viewBox="138 56 38 28" aria-hidden="true">
      <defs>
        <radialGradient id={id + 'f'} cx=".42" cy=".36" r=".8">
          <stop offset="0" stopColor="#fff" /><stop offset=".55" stopColor="#f1f4fb" />
          <stop offset=".85" stopColor="#c9d3ea" /><stop offset="1" stopColor="#9eaccb" />
        </radialGradient>
        <radialGradient id={id + 'i'} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".72" stopColor="#dbe3f5" stopOpacity=".35" />
          <stop offset=".9" stopColor="#aebbdc" stopOpacity=".8" /><stop offset="1" stopColor="#aebbdc" stopOpacity="0" />
        </radialGradient>
        <filter id={id + 'g'} x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="1.8" /></filter>
        <clipPath id={id + 'c'}><path d={EYE} /></clipPath>
      </defs>
      <path d={EYE} fill="#dff4ff" opacity=".75" filter={`url(#${id}g)`} transform="translate(156 70.5) scale(1.35) translate(-156 -70.5)" />
      <path d={EYE} fill={`url(#${id}f)`} />
      <g clipPath={`url(#${id}c)`}>
        <circle cx="156.6" cy="70.4" r="6.4" fill={`url(#${id}i)`} />
        <circle cx="156.6" cy="70.4" r="6.4" fill="none" stroke="#b7c3e2" strokeWidth=".6" opacity=".9" />
        <circle cx="156.6" cy="70.4" r="3.6" fill="none" stroke="#d6def2" strokeWidth=".4" opacity=".8" />
        <path d="M142 66.5C150 61.5 161 61 170 66.2V60H142Z" fill="#6f7ca3" opacity=".45" />
      </g>
      <path d="M142.8 72.3C147.6 62.6 160 60.8 169.4 68" fill="none" stroke="#050507" strokeWidth="1.8" strokeLinecap="round" />
      <path d={EYE} fill="none" stroke="#0a0b10" strokeWidth=".8" />
      <ellipse cx="161.2" cy="67" rx="1.9" ry="1.2" transform="rotate(-20 161.2 67)" fill="#fff" />
      <circle cx="150.8" cy="74.4" r=".7" fill="#fff" opacity=".9" />
    </svg>
  )
}
