export const OPS_REFRESH_MS = 5_000
export const FRESHNESS_TARGET_SECONDS = 5
export const REVIEW_TARGET_SECONDS = .3

type OpsAlert = {
  time: string
  title: string
  rule: string
  detail?: string
  active: boolean
  /** Prometheus에서 조건은 맞았지만 아직 알림 전(for 시간 대기) */
  pending?: boolean
}

type ReplayContext = {
  playing: boolean
  speed: number
  minute: number
}

/** null = 값이 없음(지표가 아직 없거나 수집이 끊김). 0으로 바꾸지 말고 「—」로 보여 준다 */
type Value = number | null

/** 거래 날짜 하루의 마감 점검. null = 그 값을 못 읽음, closeMismatch null = 아직 마감 전 */
export type CloseCheck = {
  day: string
  missing: Value
  duplicate: Value
  nextDay: Value
  closeMismatch: Value
}

export type OpsSnapshot = {
  throughput: Value[]
  transactionLag: Value[]
  alertLag: Value
  scorerP95: Value
  reviewP95: Value[]
  freshnessBudget: Value
  reconcile: { missing: Value; duplicate: Value; unexpected: Value }
  /** 거래 날짜별 마감 점검(날짜 순). null = Prometheus에서 못 읽음 */
  closeChecks: CloseCheck[] | null
  delayBuckets: { label: string; count: number; overTarget: boolean }[]
  alerts: OpsAlert[]
}

export interface OpsSource {
  snapshot(context?: ReplayContext): OpsSnapshot
}

const alerts: OpsAlert[] = [
  { time: '09:29', title: '처리 신선도 오류 예산을 빠르게 쓰는 중', rule: 'WhiteEyeFreshnessBurnFast', detail: '오류 예산을 평소의 14.4배 속도로 쓰는 중 (최근 1분 · 5분)', active: true },
  { time: '09:28', title: '점수 붙이기가 밀림', rule: 'WhiteEyeScorerLag', detail: '처리 지연 300초 초과가 1분 지속', active: false },
  { time: '09:12', title: '목록 밖 규칙 경보 미검토', rule: 'WhiteEyeRuleOutsideUnreviewed', active: false },
  { time: '08:54', title: '마감 목록에 미검토 거래가 남음', rule: 'WhiteEyePendingAfterClose', active: false },
]

function series(length: number, baseline: number, spread: number, phase: number) {
  return Array.from({ length }, (_, index) =>
    baseline + (Math.sin((index + phase) * 1.27) + Math.cos((index + phase) * .48)) * spread / 2,
  )
}

export const demoOpsSource: OpsSource = {
  snapshot({ playing, speed, minute } = { playing: true, speed: 10, minute: 9 * 60 + 31 }) {
    const phase = Math.floor(minute)
    const factor = speed / 10
    const throughput = series(36, 410 * factor, 68 * factor, phase).map(Math.round)
    if (!playing) throughput[throughput.length - 1] = 0

    return {
      throughput,
      transactionLag: series(24, 55, 15, phase).map(Math.round),
      alertLag: 4,
      scorerP95: .21,
      reviewP95: series(24, .18, .045, phase),
      freshnessBudget: 92,
      reconcile: { missing: 0, duplicate: 0, unexpected: 0 },
      closeChecks: [
        { day: '2022-09-07', missing: 0, duplicate: 0, nextDay: 0, closeMismatch: 0 },
        { day: '2022-09-08', missing: 0, duplicate: 0, nextDay: 0, closeMismatch: null },
      ],
      delayBuckets: [
        { label: '≤0.25', count: 46, overTarget: false },
        { label: '≤0.5', count: 82, overTarget: false },
        { label: '≤1', count: 64, overTarget: false },
        { label: '≤2', count: 38, overTarget: false },
        { label: '≤3', count: 22, overTarget: false },
        { label: '≤5', count: 12, overTarget: false },
        { label: '≤8', count: 3, overTarget: true },
        { label: '≤13', count: 1, overTarget: true },
        { label: '≤30', count: 0, overTarget: true },
        { label: '≤60', count: 0, overTarget: true },
        { label: '>60', count: 1, overTarget: true },
      ],
      alerts,
    }
  },
}
