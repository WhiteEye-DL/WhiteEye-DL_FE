import type { CloseCheck } from './opsSource'
import { Glass } from '../../ui/Glass'
import styles from './OpsPage.module.css'

/** 2022-09-07 → 9월 7일 */
const dayLabel = (day: string) => {
  const [, m, d] = day.split('-')
  return m && d ? `${Number(m)}월 ${Number(d)}일` : day
}
const cell = (value: number | null) => (value === null ? '—' : value.toLocaleString())

/** 과거 관측 기록의 판정. 현재 마감 여부는 BE 재생 상태를 사용한다. */
export function closeVerdict(row: CloseCheck): '확인 필요' | '마감 기록 없음' | '이상 없음' | '—' {
  const values = [row.missing, row.duplicate, row.nextDay, row.closeMismatch]
  if (values.some((value) => value !== null && value > 0)) return '확인 필요'
  if (row.closeMismatch === null) return '마감 기록 없음'
  return values.includes(null) ? '—' : '이상 없음'
}

const COLUMNS: { key: keyof Omit<CloseCheck, 'day'>; label: string; title: string }[] = [
  { key: 'missing', label: '누락', title: '와야 했는데 오지 않은 경보 수 (whiteeye_reconcile_missing)' },
  { key: 'duplicate', label: '중복', title: '두 번 이상 온 경보 수 — 결과에는 한 번만 반영 (whiteeye_reconcile_duplicate)' },
  { key: 'nextDay', label: '다음 날', title: '응답 직전에 걸러 낸, 그날 뒤 시각의 거래 수 (whiteeye_future_leak_total)' },
  { key: 'closeMismatch', label: '마감 차이', title: '실시간으로 만든 마감 목록과 미리 계산한 목록의 차이 (whiteeye_close_mismatch)' },
]

export function CloseChecks({ rows, currentReplay, sample = false }: {
  rows: CloseCheck[] | null
  currentReplay: { day: string; closed: boolean } | null
  sample?: boolean
}) {
  return (
    <Glass title="날짜별 마감 점검" detail={sample ? '예시' : '최근 14일 관측 기록'} source={sample ? '시연 데이터' : 'Prometheus 지표'} sourceName="whiteeye_reconcile_* · whiteeye_future_leak_total · whiteeye_close_mismatch (최근 14일)">
      {!sample && (
        <p className={styles.closeNote} role="status">
          {currentReplay
            ? `현재 재생 · ${dayLabel(currentReplay.day)} · ${currentReplay.closed ? '마감 완료' : '마감 전'}`
            : '서버에서 현재 재생 상태를 확인하지 못했어요.'}
        </p>
      )}
      {rows === null ? (
        <p className={styles.closeEmpty}>Prometheus에서 날짜별 기록을 아직 못 읽었어요.</p>
      ) : rows.length === 0 ? (
        <p className={styles.closeEmpty}>아직 재생한 날이 없어요. 하루를 재생하면 그날 줄이 생겨요.</p>
      ) : (
        <table className={styles.closeTable}>
          <thead>
            <tr>
              <th scope="col">거래 날짜</th>
              {COLUMNS.map((column) => <th key={column.key} scope="col" title={column.title}>{column.label}</th>)}
              <th scope="col">판정</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const current = row.day === currentReplay?.day
              const beforeClose = current && currentReplay?.closed === false
              const verdict = beforeClose ? '마감 전' : closeVerdict(row)
              return (
                <tr key={row.day} data-current={current || undefined}>
                  <th scope="row">{dayLabel(row.day)}{current && <><span className={styles.nowMark} aria-hidden="true" title="현재 재생 날짜"> ●</span><span className={styles.srOnly}> 현재 재생 날짜</span></>}</th>
                  {COLUMNS.map((column) => {
                    const value = beforeClose ? null : row[column.key]
                    return <td key={column.key} data-bad={(value ?? 0) > 0 || undefined}>{cell(value)}</td>
                  })}
                  <td data-verdict={verdict}>{verdict}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      <p className={styles.closeNote}>모두 0이어야 해요 · 다시 불러온 날은 이번 재생을 마감하면 기록을 볼 수 있어요.</p>
    </Glass>
  )
}
