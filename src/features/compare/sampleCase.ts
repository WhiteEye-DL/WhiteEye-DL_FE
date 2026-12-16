import type { Txn } from '../../types'

/**
 * 같은 사례 비교(S2) 시연 사례 — 시연 은행 001의 9/9 검토 목록 1위 거래(GINe+GAN (Ours) 시드 42)와
 * 같은 날 두 계좌의 앞뒤 거래(보낸 계좌의 앞뒤 송금 · 받은 계좌로 들어온 돈 · 받은 계좌가 다시 보낸 돈)를 원본에서 뽑았다.
 * 정답 라벨 · 패턴은 넣지 않는다. rank는 001 관여 후보(9/9 11,384건) 안의 GINe+GAN 시드 42 순위이고,
 * 001에 안 보이는 거래는 001 모델이 점수를 내지 않아 null이다. 금액은 BE와 같은 환산(통화별 중앙값 환율)이고 기준 거래는 BE 값.
 */
export const VIEW_BANK = '1'
export const SAMPLE_DAY = '2022-09-09'
export const TARGET_ID = '3444538'

export type CompareTxn = Txn & { rank: number | null }

/** 3D 흐름은 이 배열 순서로 번호(= 시간 순서)를 매겨서 시각 순으로 둔다 */
export const CASE_TXNS: CompareTxn[] = [
  { id: '4421698', minute: 425, from: '22:800067BB0', to: '12:800165A30', usd: 2671.29, format: 'Cheque', rank: null },
  { id: '4421699', minute: 436, from: '22:800067BB0', to: '12:800165A30', usd: 2380.61, format: 'Cash', rank: null },
  { id: '4577203', minute: 790, from: '1:800059C00', to: '10:80018E990', usd: 35.51, format: 'ACH', rank: 3230 },
  { id: '3444538', minute: 792, from: '1:800059C00', to: '12:800165A30', usd: 6402.74, format: 'ACH', rank: 1 },
  { id: '4577202', minute: 806, from: '1:800059C00', to: '10:80018E990', usd: 1518.21, format: 'Cheque', rank: 3152 },
  { id: '4701974', minute: 1052, from: '20:800103610', to: '12:800165A30', usd: 21.85, format: 'Cheque', rank: null },
  { id: '4701975', minute: 1054, from: '20:800103610', to: '12:800165A30', usd: 0.09, format: 'ACH', rank: null },
  { id: '4758251', minute: 1186, from: '12:800165A30', to: '8455:80EBDBA40', usd: 62.47, format: 'Cheque', rank: null },
  { id: '4758252', minute: 1191, from: '12:800165A30', to: '8455:80EBDBA40', usd: 178.33, format: 'Credit Card', rank: null },
  { id: '4808522', minute: 1311, from: '12:800165A30', to: '1502:800636010', usd: 803.32, format: 'Credit Card', rank: null },
  { id: '4808521', minute: 1314, from: '12:800165A30', to: '1502:800636010', usd: 450.33, format: 'Cheque', rank: null },
  { id: '4848260', minute: 1390, from: '12:800165A30', to: '1669:800A478E0', usd: 2880.65, format: 'Cheque', rank: null },
  { id: '4848261', minute: 1399, from: '12:800165A30', to: '1669:800A478E0', usd: 1285.74, format: 'Cash', rank: null },
  { id: '4848262', minute: 1407, from: '12:800165A30', to: '1669:800A478E0', usd: 297.22, format: 'ACH', rank: null },
]

/** 계좌 앞자리 = 은행 번호(앞의 0을 뺀 값, 001 → 1). 001이 보내거나 받은 거래만 001 은행에 보인다 */
export const bankOf = (account: string) => account.split(':')[0]
export const visibleTo = (bank: string, t: Txn) => bankOf(t.from) === bank || bankOf(t.to) === bank

/** 원본에서 센 9/9 하루 001 거래 수(보낸 것 · 받은 것은 자기 계좌끼리 옮긴 거래가 겹쳐 합이 후보 수보다 크다) */
export const BANK_DAY_FACTS = { sent: 7935, received: 3991, candidates: 11384, k: 500 }

/**
 * 연구 결과 API를 못 읽을 때 쓰는 시연 값 — 전종문 001 점수(9/9~18, 4모델 × 3시드)에서 이 거래의 시드 42 순위.
 * 발표 결과표와 같은 점수 파일이고, 서버 연구 결과 파일(001 · pooled)과 같은 값이다.
 */
export const SAMPLE_RANKS: { model: string; rank: number }[] = [
  { model: 'GAT', rank: 2 },
  { model: 'GINe', rank: 1 },
  { model: 'GINe+GAN (Ours)', rank: 1 },
  { model: 'LightGBM', rank: 13 },
]
