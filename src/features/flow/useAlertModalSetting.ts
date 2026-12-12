import { useState } from 'react'

// 기본이 켬이던 예전 설정(whiteeye.alertModal)은 쓰지 않는다 — 이제 기본은 멈추지 않는 알림 칸
const KEY = 'whiteeye.alertPause'

/** AI만 찾은 거래가 오면 재생을 멈추고 가운데 경고 창을 띄울지 — 브라우저에 저장. 기본은 끔(알림 칸만). */
export function useAlertModalSetting() {
  const [on, setOn] = useState(() => {
    try { return window.localStorage.getItem(KEY) === 'on' } catch { return false }
  })
  function toggle() {
    setOn((value) => {
      const next = !value
      try { window.localStorage.setItem(KEY, next ? 'on' : 'off') } catch { /* 저장 못 해도 이번 화면에서는 적용 */ }
      return next
    })
  }
  return [on, toggle] as const
}
