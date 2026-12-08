import type { AccountHistory, AiCase, Criterion, Day, Opinion, QueueItem, RuleAlert, Txn } from '../types'

/** 시안용 가짜 데이터 — 화면 모양 확인용이며 실제 점수 · 규칙 결과가 아니다. */

const m = (hhmm: string) => {
  const [h, mm] = hhmm.split(':').map(Number)
  return h * 60 + mm
}

export const CRITERIA: Record<Criterion, string> = {
  1: '분산 송금',
  2: '입금 후 송금',
  3: '연쇄 이동',
  4: '금액 급증',
}

export const OPINIONS: { value: Opinion; label: string; key: string; mark: string }[] = [
  { value: 'priority_report', label: '우선 보고 검토', key: '1', mark: '報' },
  { value: 'investigate', label: '추가 조사', key: '2', mark: '調' },
  { value: 'exclude', label: '제외', key: '3', mark: '除' },
]

export const SPEEDS = [
  { value: 1, label: '1분' },
  { value: 10, label: '10분' },
  { value: 60, label: '1시간' },
]

const RULE_TEXT: Record<string, string> = {
  'R-01': '1만 달러 넘는 송금',
  'R-02': '하루 스무 번 넘는 송금',
  'R-03': '통화를 바꿔 보낸 송금',
  'R-04': '새 계좌의 고액 이체',
  'R-05': '기준 바로 아래 금액 반복',
}
const FORMATS = ['계좌 이체', '계좌 이체', '계좌 이체', '수표', '현금', '해외 송금', '카드']

/** 같은 화면이 매번 같게 나오도록 고정 난수 */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const acct = (r: () => number) => String(1000 + Math.floor(r() * 8999))
const pick = <T>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length)]

function rule(id: string, time: string, code: string, from: string, to: string, usd: number, format: string): RuleAlert {
  const minute = m(time)
  return { id, minute, rule: code, text: RULE_TEXT[code], txn: { id, minute, from, to, usd, format } }
}

function fillerRules(seed: number, n: number, prefix: string): RuleAlert[] {
  const r = rng(seed)
  return Array.from({ length: n }, (_, i) => {
    const code = pick(r, Object.keys(RULE_TEXT))
    const minute = Math.floor(r() * 1440)
    const usd = code === 'R-01' ? 10000 + Math.round(r() * 40000) : Math.round(800 + r() * 9000)
    const id = `${prefix}${i}`
    return {
      id,
      minute,
      rule: code,
      text: RULE_TEXT[code],
      txn: { id, minute, from: acct(r), to: acct(r), usd, format: pick(r, FORMATS) },
    }
  })
}

const HEADLINE: Record<Criterion, string> = {
  1: '여러 계좌로 나눠 보낸 흐름',
  2: '들어온 돈이 곧바로 빠져나간 흐름',
  3: '여러 계좌를 차례로 거친 흐름',
  4: '평소보다 훨씬 큰 금액',
}

function fillerCases(seed: number, n: number): AiCase[] {
  const r = rng(seed)
  return Array.from({ length: n }, (_, i) => {
    const minute = Math.floor(r() * 1440)
    const from = acct(r)
    const to = acct(r)
    const usd = Math.round(1200 + r() * 9000)
    const crit = [pick(r, [1, 2, 3, 4] as Criterion[])]
    const id = `X${i + 1}`
    const evidence: Txn[] = Array.from({ length: 2 + Math.floor(r() * 3) }, (_, j) => ({
      id: `${id}-${j}`,
      minute: Math.max(0, minute - 200 + Math.floor(r() * 400)),
      from: j === 0 ? acct(r) : to,
      to: j === 0 ? from : acct(r),
      usd: Math.round(usd * (0.6 + r() * 0.5)),
      format: pick(r, FORMATS),
    }))
    return {
      id,
      name: `거래 ${id}`,
      score: Math.round((0.55 + r() * 0.3) * 100) / 100,
      criteria: crit,
      cluster: `G${4 + Math.floor(r() * 9)}`,
      headline: HEADLINE[crit[0]],
      candidate: { id, minute, from, to, usd, format: pick(r, FORMATS) },
      evidence,
    }
  })
}

const DETAILED: AiCase[] = [
  {
    id: 'A',
    name: '거래 A',
    score: 0.93,
    criteria: [3, 2],
    cluster: 'G1',
    headline: '보낸 돈이 세 계좌를 거쳐 두 시간 반 만에 돌아온 흐름',
    candidate: { id: 'A', minute: m('10:42'), from: '8021', to: '3307', usd: 4900, format: '계좌 이체' },
    evidence: [
      { id: 'A1', minute: m('11:20'), from: '3307', to: '5510', usd: 4700, format: '계좌 이체' },
      { id: 'A2', minute: m('12:05'), from: '5510', to: '7742', usd: 4550, format: '수표' },
      { id: 'A3', minute: m('13:05'), from: '7742', to: '8021', usd: 4400, format: '계좌 이체' },
    ],
  },
  {
    id: 'B',
    name: '거래 B',
    score: 0.88,
    criteria: [1],
    cluster: 'G2',
    headline: '9,800달러를 한 시간 안에 네 계좌로 나눠 보낸 흐름',
    candidate: { id: 'B', minute: m('12:14'), from: '6120', to: '2281', usd: 2450, format: '계좌 이체' },
    evidence: [
      { id: 'B0', minute: m('11:58'), from: '9034', to: '6120', usd: 9800, format: '현금' },
      { id: 'B1', minute: m('12:31'), from: '6120', to: '4410', usd: 2450, format: '계좌 이체' },
      { id: 'B2', minute: m('12:49'), from: '6120', to: '1937', usd: 2450, format: '계좌 이체' },
      { id: 'B3', minute: m('13:06'), from: '6120', to: '7005', usd: 2450, format: '계좌 이체' },
    ],
  },
  {
    id: 'C',
    name: '거래 C',
    score: 0.84,
    criteria: [2],
    cluster: 'G3',
    headline: '현금 7,000달러가 27분 만에 다른 통화로 빠져나간 흐름',
    candidate: { id: 'C', minute: m('09:58'), from: '4402', to: '8890', usd: 6800, format: '해외 송금' },
    evidence: [
      { id: 'C0', minute: m('09:31'), from: '1150', to: '4402', usd: 7000, format: '현금' },
      { id: 'C1', minute: m('08:12'), from: '1150', to: '3021', usd: 3100, format: '현금' },
    ],
  },
  {
    id: 'D',
    name: '거래 D',
    score: 0.79,
    criteria: [4, 3],
    cluster: 'G1',
    headline: '평소 300달러 안팎이던 계좌가 12,000달러를 보낸 흐름',
    candidate: { id: 'D', minute: m('16:27'), from: '7742', to: '2093', usd: 12000, format: '계좌 이체' },
    evidence: [
      { id: 'D0', minute: m('12:05'), from: '5510', to: '7742', usd: 4550, format: '수표' },
      { id: 'D1', minute: m('15:10'), from: '6644', to: '7742', usd: 7600, format: '계좌 이체' },
      { id: 'D2', minute: m('17:02'), from: '2093', to: '3888', usd: 11500, format: '해외 송금' },
    ],
  },
]

export const DAYS: Day[] = [
  {
    key: '2022-09-09',
    label: '9월 9일',
    k: 500,
    ruleTotal: 183,
    rules: [
      rule('r1', '01:20', 'R-01', '2210', '5871', 18200, '계좌 이체'),
      rule('r2', '05:40', 'R-02', '3390', '1204', 900, '카드'),
      rule('r3', '09:08', 'R-03', '6611', '9020', 5400, '해외 송금'),
      rule('r4', '11:02', 'R-04', '9981', '4410', 8800, '계좌 이체'),
      rule('r5', '14:51', 'R-05', '1820', '6655', 9700, '현금'),
      ...fillerRules(91, 178, 'r9-'),
    ],
    cases: [...DETAILED, ...fillerCases(17, 28)],
  },
  {
    key: '2022-09-10',
    label: '9월 10일',
    k: 500,
    ruleTotal: 612,
    rules: fillerRules(10, 612, 'r10-'),
    cases: [],
  },
]

export const HISTORY: Record<string, AccountHistory> = {
  '8021': { firstSeen: '9월 1일', pastAlerts: 2, pastExcluded: 1, note: '9월 4일 R-02 경보, 담당자 제외' },
  '7742': { firstSeen: '9월 6일', pastAlerts: 1, pastExcluded: 0, note: '관찰 기간에 처음 보인 지 사흘' },
  '6120': { firstSeen: '9월 2일', pastAlerts: 0, pastExcluded: 0 },
  '4402': { firstSeen: '9월 8일', pastAlerts: 0, pastExcluded: 0, note: '관찰 기간에 처음 보인 지 하루' },
}

export function historyOf(account: string): AccountHistory {
  return HISTORY[account] ?? { firstSeen: '9월 1일', pastAlerts: 0, pastExcluded: 0 }
}

/** 규칙 경보와 AI 후보를 한 목록으로 */
export function queueOf(day: Day): QueueItem[] {
  return [
    ...day.cases.map(
      (c): QueueItem => ({ kind: 'ai', id: c.id, minute: c.candidate.minute, usd: c.candidate.usd, score: c.score, cluster: c.cluster, data: c }),
    ),
    ...day.rules.map(
      (r): QueueItem => ({ kind: 'rule', id: r.id, minute: r.minute, usd: r.txn.usd, rule: r.rule, data: r }),
    ),
  ]
}

/** 하루 거래 431,396건이 시간대별로 흘러가는 모양 (새벽에 적고 낮에 많음) */
export const DAY_TOTAL = 431_396
export function processedUntil(minute: number): number {
  const curve = (x: number) => x - (1440 / (2 * Math.PI)) * 0.55 * Math.sin((2 * Math.PI * x) / 1440)
  return Math.round((DAY_TOTAL * curve(Math.min(minute, 1440))) / curve(1440))
}

export const hhmm = (minute: number) => {
  const h = Math.floor(minute / 60)
  const mm = Math.floor(minute % 60)
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export const usd = (n: number) => `${n.toLocaleString('en-US')}달러`
export const money = (n: number) => n.toLocaleString('en-US')
