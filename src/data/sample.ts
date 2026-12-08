import type { Criterion, Day, Opinion } from '../types'

/** 시안용 가짜 데이터 — 모양 확인용이며 실제 점수 · 규칙 결과가 아니다. */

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

export const OPINIONS: { value: Opinion; label: string; key: string }[] = [
  { value: 'priority_report', label: '우선 보고 검토', key: '1' },
  { value: 'investigate', label: '추가 조사', key: '2' },
  { value: 'exclude', label: '제외', key: '3' },
]

export const SPEEDS = [
  { value: 1, label: '1분' },
  { value: 10, label: '10분' },
  { value: 60, label: '1시간' },
]

export const DAYS: Day[] = [
  {
    key: '2022-09-09',
    label: '9월 9일',
    k: 500,
    ruleTotal: 183,
    rules: [
      { id: 'r1', minute: m('01:20'), rule: 'R-01', text: '1만 달러 넘는 송금' },
      { id: 'r2', minute: m('05:40'), rule: 'R-02', text: '하루 스무 번 넘는 송금' },
      { id: 'r3', minute: m('09:08'), rule: 'R-03', text: '통화를 바꿔 보낸 송금' },
      { id: 'r4', minute: m('11:02'), rule: 'R-04', text: '새 계좌의 고액 이체' },
      { id: 'r5', minute: m('14:51'), rule: 'R-05', text: '기준 바로 아래 금액 반복' },
      { id: 'r6', minute: m('19:48'), rule: 'R-01', text: '1만 달러 넘는 송금' },
      { id: 'r7', minute: m('22:15'), rule: 'R-02', text: '하루 스무 번 넘는 송금' },
    ],
    cases: [
      {
        id: 'A',
        name: '거래 A',
        score: 0.93,
        criteria: [3, 2],
        cluster: 'G1',
        headline: '보낸 4,900달러가 세 계좌를 거쳐 두 시간 반 만에 돌아왔습니다.',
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
        headline: '9,800달러를 한 시간 안에 네 계좌로 2,450달러씩 나눠 보냈습니다.',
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
        headline: '현금으로 들어온 7,000달러가 27분 만에 다른 통화로 빠져나갔습니다.',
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
        headline: '평소 300달러 안팎이던 계좌가 하루 만에 12,000달러를 보냈습니다.',
        candidate: { id: 'D', minute: m('16:27'), from: '7742', to: '2093', usd: 12000, format: '계좌 이체' },
        evidence: [
          { id: 'D0', minute: m('12:05'), from: '5510', to: '7742', usd: 4550, format: '수표' },
          { id: 'D1', minute: m('15:10'), from: '6644', to: '7742', usd: 7600, format: '계좌 이체' },
          { id: 'D2', minute: m('17:02'), from: '2093', to: '3888', usd: 11500, format: '해외 송금' },
        ],
      },
    ],
  },
  {
    key: '2022-09-10',
    label: '9월 10일',
    k: 500,
    ruleTotal: 612,
    rules: [
      { id: 's1', minute: m('00:40'), rule: 'R-02', text: '하루 스무 번 넘는 송금' },
      { id: 's2', minute: m('03:15'), rule: 'R-01', text: '1만 달러 넘는 송금' },
      { id: 's3', minute: m('06:02'), rule: 'R-05', text: '기준 바로 아래 금액 반복' },
      { id: 's4', minute: m('08:44'), rule: 'R-04', text: '새 계좌의 고액 이체' },
      { id: 's5', minute: m('10:30'), rule: 'R-01', text: '1만 달러 넘는 송금' },
      { id: 's6', minute: m('13:12'), rule: 'R-02', text: '하루 스무 번 넘는 송금' },
      { id: 's7', minute: m('15:57'), rule: 'R-03', text: '통화를 바꿔 보낸 송금' },
      { id: 's8', minute: m('18:20'), rule: 'R-05', text: '기준 바로 아래 금액 반복' },
      { id: 's9', minute: m('21:41'), rule: 'R-01', text: '1만 달러 넘는 송금' },
    ],
    cases: [],
  },
]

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
