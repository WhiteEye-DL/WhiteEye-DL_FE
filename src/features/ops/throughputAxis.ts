/** 초당 거래 수 그래프 눈금 최댓값: 기본 600, 넘으면 600 단위로 올림 (값 없음 null은 무시) */
export function throughputAxisMax(values: (number | null)[]): number {
  const peak = values.reduce<number>((acc, v) => (v !== null && v > acc ? v : acc), 0)
  return peak <= 600 ? 600 : Math.ceil(peak / 600) * 600
}
