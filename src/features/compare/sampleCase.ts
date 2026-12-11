import type { Txn } from '../../types'

/**
 * 같은 사례 비교(S2) 시안용 고정 사례 — 9/7 서빙 샘플(BE data/service_sample_val0907)에서 뽑았다.
 * 기준 거래는 070 은행 계좌가 보낸 거래 중 기존 전체 시야 모델(C-ref) 순위가 높은 것,
 * 나머지는 같은 날 두 계좌의 앞뒤 거래와 받은 계좌가 다시 보낸 거래다. 정답 라벨 · 패턴은 넣지 않는다.
 * 순위는 C-ref(기존 전체 시야 LightGBM)의 하루 순위다. A · B 순위는 아직 실험 전이라 없다.
 */
export const VIEW_BANK = '70'
export const SAMPLE_DAY = '2022-09-07'
export const DAY_TOTAL = 482751
export const TARGET_ID = '3510079'

export type CompareTxn = Txn & { rank: number }

export const CASE_TXNS: CompareTxn[] = [
  { id: '3510079', minute: 756, from: '70:100428660', to: '217680:807B2F0E0', usd: 3697.58, format: 'Cheque', rank: 1279 },
  { id: '3510361', minute: 756, from: '70:100428660', to: '1601:8098C0300', usd: 1593.28, format: 'Cash', rank: 35317 },
  { id: '3511776', minute: 756, from: '70:100428660', to: '32464:811CA6170', usd: 87.03, format: 'Credit Card', rank: 15336 },
  { id: '3512221', minute: 756, from: '70:100428660', to: '246279:8147C8480', usd: 3793.78, format: 'Cash', rank: 24549 },
  { id: '3510768', minute: 767, from: '217680:807B2F0E0', to: '214621:80BBF3CD0', usd: 164.91, format: 'Cheque', rank: 300522 },
  { id: '3510769', minute: 774, from: '217680:807B2F0E0', to: '214621:80BBF3CD0', usd: 174.2, format: 'Credit Card', rank: 300523 },
  { id: '3549130', minute: 883, from: '12803:805B92780', to: '217680:807B2F0E0', usd: 518.72, format: 'Cheque', rank: 466142 },
  { id: '3549131', minute: 885, from: '12803:805B92780', to: '217680:807B2F0E0', usd: 785.99, format: 'Credit Card', rank: 466143 },
  { id: '3578781', minute: 965, from: '217680:807B2F0E0', to: '115915:809BDC340', usd: 2572.47, format: 'Cheque', rank: 348013 },
  { id: '3578782', minute: 976, from: '217680:807B2F0E0', to: '115915:809BDC340', usd: 375.78, format: 'ACH', rank: 109524 },
]

/** 계좌 앞자리 = 은행 번호. 070이 보내거나 받은 거래만 070 은행에 보인다 */
export const bankOf = (account: string) => account.split(':')[0]
export const visibleTo = (bank: string, t: Txn) => bankOf(t.from) === bank || bankOf(t.to) === bank

/** 9/7 샘플 전체에서 센 값 — 070은 보내기만 하고, C-ref 상위 500에는 070 거래가 없다 */
export const BANK_DAY_FACTS = { sent: 49726, received: 0, bestRank: 1029, k: 500 }
