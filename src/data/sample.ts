import type {
  AccountHistory,
  AiRecommendation,
  Criterion,
  Day,
  Opinion,
  OutOfListRuleAlert,
  RuleHit,
  Txn,
  UnifiedCase,
} from '../types'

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
  5: '여러 계좌에서 모임',
}

/** 검토 기준 ①~⑤의 판정 조건 — BE `whiteeye_be/criteria.py`와 같은 정의(24시간 창은 같은 분 거래를 뺌) */
export const CRITERIA_HELP: Record<Criterion, string> = {
  1: '보낸 계좌가 24시간 안에 서로 다른 3곳 이상으로 돈을 보냈으면 해당',
  2: '보낸 계좌가 24시간 안에 받은 돈이 이번 송금액의 절반 이상이면 해당 — 들어온 돈을 곧바로 내보낸 흐름',
  3: '24시간 안에 돈이 계좌 3단계를 차례로 거쳐 보낸 계좌까지 왔으면 해당',
  4: '이번 송금이 그 계좌의 이전 송금 중앙값의 5배 이상이면 해당. 이전 송금이 3건 미만이면 판단 불가',
  5: '받는 계좌로 24시간 안에 서로 다른 3곳 이상이 돈을 보냈으면 해당(이번 보낸 계좌 포함)',
}

export const OPINIONS: { value: Opinion; label: string; key: string; mark: string }[] = [
  { value: 'priority_report', label: '우선 보고 검토', key: '1', mark: '報' },
  { value: 'investigate', label: '추가 조사', key: '2', mark: '調' },
  { value: 'exclude', label: '제외', key: '3', mark: '除' },
]

export const AI_RECOMMENDATIONS: Record<AiRecommendation, string> = {
  recommend_priority_review: '우선 검토 권고',
  recommend_investigation: '추가 조사 권고',
}

export const SPEEDS = [
  { value: 1, label: '1분' },
  { value: 10, label: '10분' },
  { value: 60, label: '1시간' },
]

export const RULE_TEXT: Record<string, string> = {
  'R-01': '1만 달러 넘는 송금',
  'R-02': '하루 스무 번 넘는 송금',
  'R-03': '통화를 바꿔 보낸 송금',
  'R-04': '새 계좌의 고액 이체',
  'R-05': '기준 바로 아래 금액 반복',
}

const FORMATS = ['계좌 이체', '계좌 이체', '계좌 이체', '수표', '현금', '해외 송금', '카드']
const MODEL_RUN_ID = 'lgbm-relhist-common_v1-s42'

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
const ruleHit = (code: string): RuleHit => ({ rule_id: code, reason_text: RULE_TEXT[code] ?? code })

const HEADLINE: Record<Criterion, string> = {
  1: '여러 계좌로 나눠 보낸 흐름',
  2: '들어온 돈이 곧바로 빠져나간 흐름',
  3: '여러 계좌를 차례로 거친 흐름',
  4: '평소보다 훨씬 큰 금액',
  5: '여러 계좌에서 한 계좌로 모인 흐름',
}

function sortAndRankTopK(cases: Omit<UnifiedCase, 'rank_in_day'>[], k: number): UnifiedCase[] {
  return [...cases]
    .sort((a, b) => b.score - a.score || a.tx_id.localeCompare(b.tx_id, 'en', { numeric: true }))
    .slice(0, k)
    .map((c, idx) => ({ ...c, rank_in_day: idx + 1 }))
}

function fillerCases(
  seed: number,
  n: number,
  dateKey: string,
  idPrefix: string,
  scoreBase = 1.4,
  scoreSpan = 2.1,
): Omit<UnifiedCase, 'rank_in_day'>[] {
  const r = rng(seed)
  const dayDigits = dateKey.replace(/-/g, '')
  return Array.from({ length: n }, (_, i) => {
    const minute = Math.floor(r() * 1440)
    const from = acct(r)
    const to = acct(r)
    const usdVal = Math.round(1200 + r() * 14500)
    const crit = [pick(r, [1, 2, 3, 4] as Criterion[])]
    const id = `${idPrefix}${i + 1}`
    const tx_id = String(seed * 100 + i)
    const evidence: Txn[] = Array.from({ length: 2 + Math.floor(r() * 3) }, (_, j) => ({
      id: `${id}-${j}`,
      minute: Math.max(0, minute - 200 + Math.floor(r() * 400)),
      from: j === 0 ? acct(r) : to,
      to: j === 0 ? from : acct(r),
      usd: Math.round(usdVal * (0.6 + r() * 0.5)),
      format: pick(r, FORMATS),
    }))
    const hits: RuleHit[] = []
    if (usdVal >= 10000) hits.push(ruleHit('R-01'))
    else if (r() < 0.24) hits.push(ruleHit(pick(r, ['R-02', 'R-03', 'R-04', 'R-05'])))

    return {
      id,
      tx_id,
      case_id: `C-${dayDigits}-${tx_id.padStart(6, '0')}`,
      name: `거래 ${id}`,
      score: Math.round((scoreBase + r() * scoreSpan) * 100) / 100,
      model_run_id: MODEL_RUN_ID,
      criteria: crit,
      cluster: `G${4 + Math.floor(r() * 9)}`,
      headline: HEADLINE[crit[0]],
      candidate: { id, minute, from, to, usd: usdVal, format: pick(r, FORMATS) },
      evidence,
      rule_hits: hits,
    }
  })
}

function fillerOutOfListRules(seed: number, n: number, prefix: string, startRank = 501): OutOfListRuleAlert[] {
  const r = rng(seed)
  return Array.from({ length: n }, (_, i) => {
    const code = pick(r, Object.keys(RULE_TEXT))
    const minute = Math.floor(r() * 1440)
    const usdVal = code === 'R-01' ? 10000 + Math.round(r() * 40000) : Math.round(800 + r() * 9000)
    const id = `${prefix}${i}`
    const tx_id = String(5000 + i)
    return {
      id,
      tx_id,
      minute,
      score: Math.round((0.18 + r() * 0.45) * 100) / 100,
      rank_in_day: startRank + i,
      rule_hits: [ruleHit(code)],
      txn: { id, minute, from: acct(r), to: acct(r), usd: usdVal, format: pick(r, FORMATS) },
    }
  })
}

/** case_facts.example.json 기준 대표 사례 (2022-09-07, tx_id=100) */
const CASE_TX100: Omit<UnifiedCase, 'rank_in_day'> = {
  id: 'TX100',
  tx_id: '100',
  case_id: 'C-20220907-000100',
  name: '거래 100',
  score: 3.21,
  model_run_id: MODEL_RUN_ID,
  criteria: [1, 2],
  cluster: 'G0',
  headline: '직전 24시간 내 11,500달러 입금 후 12,500달러 송금 및 4곳 분산 이체 흐름',
  candidate: {
    id: '100',
    minute: m('13:05'),
    from: '11:8000A1',
    to: '22:8000B2',
    usd: 12500,
    format: 'ACH',
  },
  evidence: [
    { id: '90', minute: m('09:40'), from: '33:8000Z9', to: '11:8000A1', usd: 11500, format: 'ACH' },
    { id: '101', minute: m('13:20'), from: '11:8000A1', to: '44:8000C3', usd: 3100, format: 'ACH' },
  ],
  rule_hits: [ruleHit('R-01')],
}

const DETAILED_0909: Omit<UnifiedCase, 'rank_in_day'>[] = [
  {
    id: 'A',
    tx_id: '1001',
    case_id: 'C-20220909-001001',
    name: '거래 A',
    score: 3.93,
    model_run_id: MODEL_RUN_ID,
    criteria: [3, 2],
    cluster: 'G1',
    headline: '보낸 돈이 세 계좌를 거쳐 두 시간 반 만에 돌아온 흐름',
    candidate: { id: 'A', minute: m('10:42'), from: '8021', to: '3307', usd: 4900, format: '계좌 이체' },
    evidence: [
      { id: 'A1', minute: m('11:20'), from: '3307', to: '5510', usd: 4700, format: '계좌 이체' },
      { id: 'A2', minute: m('12:05'), from: '5510', to: '7742', usd: 4550, format: '수표' },
      { id: 'A3', minute: m('13:05'), from: '7742', to: '8021', usd: 4400, format: '계좌 이체' },
    ],
    rule_hits: [],
  },
  {
    id: 'B',
    tx_id: '1002',
    case_id: 'C-20220909-001002',
    name: '거래 B',
    score: 3.68,
    model_run_id: MODEL_RUN_ID,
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
    rule_hits: [ruleHit('R-05')],
  },
  {
    id: 'C',
    tx_id: '1003',
    case_id: 'C-20220909-001003',
    name: '거래 C',
    score: 3.44,
    model_run_id: MODEL_RUN_ID,
    criteria: [2],
    cluster: 'G3',
    headline: '현금 7,000달러가 27분 만에 다른 통화로 빠져나간 흐름',
    candidate: { id: 'C', minute: m('09:58'), from: '4402', to: '8890', usd: 6800, format: '해외 송금' },
    evidence: [
      { id: 'C0', minute: m('09:31'), from: '1150', to: '4402', usd: 7000, format: '현금' },
      { id: 'C1', minute: m('08:12'), from: '1150', to: '3021', usd: 3100, format: '현금' },
    ],
    rule_hits: [ruleHit('R-03')],
  },
  {
    id: 'D',
    tx_id: '1004',
    case_id: 'C-20220909-001004',
    name: '거래 D',
    score: 3.19,
    model_run_id: MODEL_RUN_ID,
    criteria: [4, 3],
    cluster: 'G1',
    headline: '평소 300달러 안팎이던 계좌가 12,000달러를 보낸 흐름',
    candidate: { id: 'D', minute: m('16:27'), from: '7742', to: '2093', usd: 12000, format: '계좌 이체' },
    evidence: [
      { id: 'D0', minute: m('12:05'), from: '5510', to: '7742', usd: 4550, format: '수표' },
      { id: 'D1', minute: m('15:10'), from: '6644', to: '7742', usd: 7600, format: '계좌 이체' },
      { id: 'D2', minute: m('17:02'), from: '2093', to: '3888', usd: 11500, format: '해외 송금' },
    ],
    rule_hits: [ruleHit('R-01'), ruleHit('R-04')],
  },
]

export const DAYS: Day[] = [
  {
    key: '2022-09-07',
    label: '9월 7일',
    k: 500,
    cases: sortAndRankTopK(
      [
        CASE_TX100,
        // 6건은 TX100보다 높은 점수로 두어 TX100이 rank_in_day=7과 일치하게 구성
        ...fillerCases(701, 6, '2022-09-07', 'V', 3.25, 0.7),
        ...fillerCases(702, 23, '2022-09-07', 'W', 1.2, 1.9),
      ],
      500,
    ),
    outOfListRules: fillerOutOfListRules(709, 48, 'r7-'),
  },
  {
    key: '2022-09-09',
    label: '9월 9일',
    k: 500,
    cases: sortAndRankTopK([...DETAILED_0909, ...fillerCases(17, 28, '2022-09-09', 'X', 1.1, 2.0)], 500),
    outOfListRules: fillerOutOfListRules(91, 145, 'r9-'),
  },
  {
    key: '2022-09-10',
    label: '9월 10일',
    k: 500,
    cases: sortAndRankTopK(fillerCases(1010, 32, '2022-09-10', 'T', 1.3, 2.3), 500),
    outOfListRules: fillerOutOfListRules(10, 560, 'r10-'),
  },
]

export const HISTORY: Record<string, AccountHistory> = {
  '11:8000A1': { firstSeen: '9월 1일', pastAlerts: 1, pastExcluded: 0, note: '24시간 내 11,500달러 입금 후 분산 송금' },
  '22:8000B2': { firstSeen: '9월 3일', pastAlerts: 0, pastExcluded: 0 },
  '8021': { firstSeen: '9월 1일', pastAlerts: 2, pastExcluded: 1, note: '9월 4일 R-02 경보, 담당자 제외' },
  '7742': { firstSeen: '9월 6일', pastAlerts: 1, pastExcluded: 0, note: '관찰 기간에 처음 보인 지 사흘' },
  '6120': { firstSeen: '9월 2일', pastAlerts: 0, pastExcluded: 0 },
  '4402': { firstSeen: '9월 8일', pastAlerts: 0, pastExcluded: 0, note: '관찰 기간에 처음 보인 지 하루' },
}

export function historyOf(account: string): AccountHistory {
  return HISTORY[account] ?? { firstSeen: '9월 1일', pastAlerts: 0, pastExcluded: 0 }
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

/** 금액은 어느 화면에서나 센트까지만. 소수가 있으면 두 자리로 맞춘다. */
export const money = (n: number) => {
  const cents = Math.round(n * 100) / 100
  return cents.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(cents) ? 0 : 2, maximumFractionDigits: 2 })
}
/** 원래 통화 금액. 비트코인은 1보다 훨씬 작은 값이 많아 6자리까지 보인다(달러 환산은 money) */
export const amountIn = (n: number, currency: string) =>
  currency === 'Bitcoin' ? n.toLocaleString('en-US', { maximumFractionDigits: 6 }) : money(n)
export const usd = (n: number) => `${money(n)}달러`