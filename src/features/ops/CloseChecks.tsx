import type { CloseCheck } from './opsSource'
import { Glass } from '../../ui/Glass'
import styles from './OpsPage.module.css'

/** 2022-09-07 → 9월 7일 */
const dayLabel = (day: string) => {
  const [, m, d] = day.split('-')
  return m && d ? `${Number(m)}월 ${Number(d)}일` : day
}
const cell = (value: number | null) => (value === null ? '—' : value.toLocaleString())

/** 아는 값 중 0이 아닌 게 있으면 확인 필요, 마감 결과가 아직 없으면 마감 전 */
export function closeVerdict(row: CloseCheck): '확인 필요' | '마감 전' | '이상 없음' | '—' {
  const values = [row.missing, row.duplicate, row.nextDay, row.closeMismatch]
  if (values.some((value) => value !== null && value > 0)) return '확인 필요'
  if (row.closeMismatch === null) return '마감 전'
  return values.includes(null) ? '—' : '이상 없음'
}

const COLUMNS: { key: keyof Omit<CloseCheck, 'day'>; label: string; title: string }[] = [
  { key: 'missing', label: '누락', title: '와야 했는데 오지 않은 경보 수 (whiteeye_reconcile_missing)' },
  { key: 'duplicate', label: '중복', title: '두 번 이상 온 경보 수 — 결과에는 한 번만 반영 (whiteeye_reconcile_duplicate)' },
  { key: 'nextDay', label: '다음 날', title: '응답 직전에 걸러 낸, 그날 뒤 시각의 거래 수 (whiteeye_future_leak_total)' },
  { key: 'closeMismatch', label: '마감 차이', title: '실시간으로 만든 마감 목록과 미리 계산한 목록의 차이 (whiteeye_close_mismatch)' },
]

export function CloseChecks({ rows, currentDay }: { rows: CloseCheck[] | null; currentDay: string | null }) {
  return (
    <Glass title="날짜별 마감 점검" detail="마지막 재생 기준" source="Prometheus 지표" sourceName="whiteeye_reconcile_* · whiteeye_future_leak_total · whiteeye_close_mismatch (최근 14일)">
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
              const verdict = closeVerdict(row)
              return (
                <tr key={row.day} data-current={row.day === currentDay || undefined}>
                  <th scope="row">{dayLabel(row.day)}{row.day === currentDay && <><span className={styles.nowMark} aria-hidden="true" title="지금 재생 중인 날"> ●</span><span className={styles.srOnly}> 재생 중</span></>}</th>
                  {COLUMNS.map((column) => (
                    <td key={column.key} data-bad={(row[column.key] ?? 0) > 0 || undefined}>
                      {column.key === 'closeMismatch' && row.closeMismatch === null ? '—' : cell(row[column.key])}
                    </td>
                  ))}
                  <td data-verdict={verdict}>{verdict}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      <p className={styles.closeNote}>모두 0이어야 해요 · ● 지금 재생 중인 날 · 열 이름에 마우스를 올리면 설명</p>
    </Glass>
  )
}
