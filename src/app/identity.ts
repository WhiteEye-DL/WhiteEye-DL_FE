/**
 * 공개 체험 서버(BE `WHITEEYE_PUBLIC_DEMO=1`)에서 쓰는 두 값.
 *
 * - 방문자 ID: 브라우저마다 한 번 만드는 임의 값. BE가 의견 · 보고서를 이 값마다 따로 저장해서,
 *   청중이 남긴 기록은 본인 브라우저에만 보이고 발표 화면과 섞이지 않는다. 평소 모드 BE는 무시한다.
 * - 발표자 키: 발표자가 주소에 `?presenter=<키>`를 붙여 한 번 열면 이 탭에만 저장(sessionStorage)하고
 *   주소창에서 지운다. 재생 조작은 이 키가 있어야 된다. `?presenter=off`로 지운다.
 */
const VISITOR_KEY = 'whiteeye.visitor'
const PRESENTER_KEY = 'whiteeye.presenterKey'
const VISITOR_FORMAT = /^[A-Za-z0-9_-]{16,64}$/

function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function visitorId(): string {
  try {
    const saved = localStorage.getItem(VISITOR_KEY)
    if (saved && VISITOR_FORMAT.test(saved)) return saved
    const id = randomId()
    localStorage.setItem(VISITOR_KEY, id)
    return id
  } catch {
    return memoryId ??= randomId() // 저장소를 못 쓰는 브라우저(사생활 보호 모드 등)는 이 창 동안만
  }
}
let memoryId: string | undefined

export function presenterKey(): string | null {
  try {
    return sessionStorage.getItem(PRESENTER_KEY)
  } catch {
    return null
  }
}

/** 주소의 `presenter` 값을 이 탭에 옮기고 주소창에서 지운다(화면 캡처 · 공유 링크에 남지 않게). */
export function capturePresenterKey(): void {
  const url = new URL(window.location.href)
  const [hashPath, hashQuery = ''] = url.hash.split('?')
  const hashParams = new URLSearchParams(hashQuery)
  const value = url.searchParams.get('presenter') ?? hashParams.get('presenter')
  if (value === null) return
  try {
    if (value === 'off' || !value.trim()) sessionStorage.removeItem(PRESENTER_KEY)
    else sessionStorage.setItem(PRESENTER_KEY, value.trim())
  } catch {
    // 저장소를 못 쓰면 발표자 키 없이 연다
  }
  url.searchParams.delete('presenter')
  hashParams.delete('presenter')
  url.hash = hashParams.size ? `${hashPath}?${hashParams.toString()}` : hashPath
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
}

/** API 요청마다 붙이는 헤더 */
export function identityHeaders(): Record<string, string> {
  const key = presenterKey()
  return { 'X-WhiteEye-Visitor': visitorId(), ...(key ? { 'X-WhiteEye-Admin-Token': key } : {}) }
}
