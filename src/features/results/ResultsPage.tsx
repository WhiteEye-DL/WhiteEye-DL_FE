import { useState } from 'react'
import { Glass } from '../../ui/Glass'
import { dataVersionsDiffer, STATUS_LABEL } from '../live/research'
import { dayOptions, kOptions, percent, summaryRows, useResearchSummary } from '../live/researchSummary'
import styles from './ResultsPage.module.css'

const BANK_ID = '070'
/** 주 조사량(공통 명세 D-V5) */
const MAIN_K = 500

const dayLabel = (day: string) => (day === 'all' ? '9/7~8 합계' : `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`)
const num = (value: number) => value.toLocaleString('en-US')

/** 연구 결과 요약(S1). 같은 은행 · 날짜 · 조사량에서 모델마다 얼마나 찾았는지를 BE 연구 결과 그대로 보여 준다. */
export function ResultsPage() {
  const research = useResearchSummary(BANK_ID)
  const [pickedDay, setDay] = useState('all')
  const [pickedK, setK] = useState(MAIN_K)

  const runs = research.source === 'api' ? research.runs : []
  const metrics = research.source === 'api' ? research.metrics : []
  const days = dayOptions(metrics)
  const ks = kOptions(metrics)
  // 파일에 없는 날짜 · 조사량을 고른 채로 두지 않는다
  const day = days.includes(pickedDay) ? pickedDay : days[0] ?? pickedDay
  const k = ks.includes(pickedK) ? pickedK : ks[0] ?? pickedK
  const rows = summaryRows(runs, metrics, day, k)
  const scope = metrics.find((m) => m.day === day && m.k === k && m.status !== 'not_run')
  const failed = research.source === 'unavailable' && research.failed
  const notes = [...new Set(runs.map((run) => run.notes).filter((note): note is string => Boolean(note)))]

  return (
    <section className={styles.page}>
      {research.source === 'api' && metrics.length > 0 && (
        <div className={styles.toolbar}>
          <div className={styles.choice} role="radiogroup" aria-label="평가 날짜">
            <span>평가 날짜</span>
            {days.map((item) => (
              <button key={item} type="button" role="radio" aria-checked={item === day} onClick={() => setDay(item)}>{dayLabel(item)}</button>
            ))}
          </div>
          <div className={styles.choice} role="radiogroup" aria-label="하루 조사량">
            <span>하루 조사량</span>
            {ks.map((item) => (
              <button key={item} type="button" role="radio" aria-checked={item === k} onClick={() => setK(item)}>{num(item)}건</button>
            ))}
          </div>
        </div>
      )}

      <div className={styles.grid}>
        <div className={styles.column}>
          <Glass title={`${BANK_ID} 은행 시야에서 모델별로 찾은 자금세탁 거래`}
            detail={scope ? `${dayLabel(day)} · 하루 조사량 ${num(k)}건` : undefined}>
            <div className={styles.scroll}>
              <table className={styles.table} aria-label="모델별 결과">
                <thead>
                  <tr>
                    <th scope="col">조건 · 모델</th><th scope="col">찾은 건수</th><th scope="col">재현율</th>
                    <th scope="col">정밀도</th><th scope="col">AP</th><th scope="col">상태</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.key} data-empty={row.found === 'N/A' || undefined}>
                      <th scope="row">{row.model ?? row.label}{row.model && <small>{row.label}</small>}</th>
                      <td className={styles.found}>{row.found}{row.positives && <small>실제 {row.positives} 중</small>}</td>
                      <td>{row.recall}</td><td>{row.precision}</td><td>{row.ap}</td>
                      <td><span className={styles.status} data-state={row.state}>
                        {research.source === 'loading' ? '읽는 중' : failed ? '확인 못 함' : row.status}
                      </span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {research.source === 'loading' && <p className={styles.note} role="status">연구 결과를 읽는 중이에요.</p>}
            {research.source === 'unavailable' && <p className={styles.note} role="status">{research.reason}. 숫자를 대신 채우지 않아요.</p>}
            {scope?.n_candidates != null && (
              <p className={styles.note}>
                후보 거래 {num(scope.n_candidates)}건{scope.n_reviewed != null && ` 중 ${num(scope.n_reviewed)}건을 검토한 결과`}예요
                {scope.k_ratio != null && ` (하루 후보의 ${percent(scope.k_ratio)})`}. 모델은 이름 순이에요.
              </p>
            )}
            {dataVersionsDiffer(runs) && <p className={styles.warn}>A와 B1의 데이터 버전이 달라서 나란히 비교할 수 없어요.</p>}
            {runs.some((run) => run.scenario === 'C-ref' && run.status !== 'not_run') && (
              <p className={styles.note}>C-ref는 모든 은행 거래로 낸 점수라 참고로만 봐요.</p>
            )}
          </Glass>

          {ks.length > 1 && (
            <Glass title="조사량을 바꾸면 찾은 건수" detail={dayLabel(day)}>
              <div className={styles.scroll}>
                <table className={styles.table} aria-label="조사량별 찾은 건수">
                  <thead>
                    <tr><th scope="col">모델</th>{ks.map((item) => <th key={item} scope="col" data-on={item === k || undefined}>{num(item)}건</th>)}</tr>
                  </thead>
                  <tbody>
                    {rows.filter((row) => row.model).map((row) => (
                      <tr key={row.key}>
                        <th scope="row">{row.model}<small>{row.label}</small></th>
                        {ks.map((item) => (
                          <td key={item} data-on={item === k || undefined}>
                            {summaryRows(runs, metrics, day, item).find((other) => other.key === row.key)!.found}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Glass>
          )}
        </div>

        <div className={styles.column}>
          {notes.length > 0 && (
            <Glass title="결과를 볼 때 주의할 점">
              <ul className={styles.notes}>{notes.map((note) => <li key={note}>{note}</li>)}</ul>
            </Glass>
          )}
          <Glass title="읽는 법">
            <dl className={styles.terms}>
              <dt>재현율</dt><dd>실제 자금세탁 거래 중 조사 목록에 든 비율</dd>
              <dt>정밀도</dt><dd>조사한 거래 중 실제 자금세탁이었던 비율</dd>
              <dt>AP</dt><dd>조사량과 상관없이 자금세탁 거래를 얼마나 앞 순위에 두는지. 1에 가까울수록 앞쪽</dd>
              <dt>하루 조사량</dt><dd>비교하려고 정한 값이고, 적정 조사량이라는 뜻은 아니에요</dd>
              <dt>N/A</dt><dd>값이 없다는 뜻. 0건과 달라요</dd>
            </dl>
          </Glass>
          {runs.length > 0 && (
            <Glass title="결과 파일" detail={`${runs.length}묶음`}>
              <details className={styles.runsWrap}>
              <summary>상세 정보 · 결과 파일 이름과 데이터 버전</summary>
              <ul className={styles.runs}>
                {runs.map((run) => (
                  <li key={run.run_id}>
                    <b>{run.run_id}</b>
                    <span>{run.scenario} · {STATUS_LABEL[run.status]} · {run.created_at.slice(0, 16).replace('T', ' ')}</span>
                    {run.data_version && <span>데이터 {run.data_version}</span>}
                  </li>
                ))}
              </ul>
              </details>
            </Glass>
          )}
        </div>
      </div>
    </section>
  )
}
