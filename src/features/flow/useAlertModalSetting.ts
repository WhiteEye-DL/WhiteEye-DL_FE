import { useState } from 'react'

const KEY = 'whiteeye.alertModal'

/** 이상거래 경고 창을 띄울지 — 브라우저에 저장해 새로고침해도 유지한다. 기본은 켬. */
export function useAlertModalSetting() {
  const [on, setOn] = useState(() => {
    try { return window.localStorage.getItem(KEY) !== 'off' } catch { return true }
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
