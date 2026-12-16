import { useState } from 'react'
import { Glass } from '../../ui/Glass'
import { dataVersionsDiffer, defaultSeed, pickSeed, seedOptions, STATUS_LABEL } from '../live/research'
import { dayOptions, kOptions, percent, seedMeanAp, summaryRows, useResearchSummary } from '../live/researchSummary'
import styles from './ResultsPage.module.css'

/** 시연 은행(12/16 전종문 결정, 발표 결과표의 사례 은행) */
const BANK_ID = '001'
/** 주 조사량(공통 명세 D-V5) */
const MAIN_K = 500

const shortDay = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`
const dayLabel = (day: string) => (day === 'all' ? '평가 기간 합계' : shortDay(day))
const num = (value: number) => value.toLocaleString('en-US')

/** 연구 결과 요약(S1). 같은 은행 · 날짜 · 조사량에서 모델마다 얼마나 찾았는지를 BE 연구 결과 그대로 보여 준다. */
export function ResultsPage() {
  const research = useResearchSummary(BANK_ID)
  const [pickedDay, setDay] = useState('all')
  const [pickedK, setK] = useState(MAIN_K)

  const allRuns = research.source === 'api' ? research.runs : []
  const seeds = seedOptions(allRuns)
  const [pickedSeed, setSeed] = useState<number | null>(null)
  const seed = pickedSeed !== null && seeds.includes(pickedSeed) ? pickedSeed : defaultSeed(seeds)
  const runs = pickSeed(allRuns, seed)
  const metrics = research.source === 'api' ? research.metrics : []
  // 후보가 하루 조사량(가장 작은 K)보다 적은 날은 날짜 단추에서 빼고 합계에만 둔다(9/11~18은 하루 0~9건)
  const minK = Math.min(...kOptions(metrics))
  const thin = dayOptions(metrics).filter((item) => item !== 'all' && metrics.some((m) => m.day === item && m.n_candidates != null && m.n_candidates < minK))
  const days = dayOptions(metrics).filter((item) => !thin.includes(item))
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
          {seeds.length > 0 && (
            <div className={styles.choice} role="radiogroup" aria-label="학습 시드">
              <span>시드</span>
              {seeds.map((item) => (
                <button key={item} type="button" role="radio" aria-checked={item === seed} onClick={() => setSeed(item)}>{item}</button>
              ))}
            </div>
          )}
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
            detail={scope ? `${dayLabel(day)} · 하루 조사량 ${num(k)}건${seed !== null ? ` · 시드 ${seed}` : ''}` : undefined}>
            <div className={styles.scroll}>
              <table className={styles.table} aria-label="모델별 결과">
                <thead>
                  <tr>
                    <th scope="col">조건 · 모델</th><th scope="col">발견 건수</th><th scope="col">재현율</th>
                    <th scope="col">정밀도</th><th scope="col">AP</th>
                    {seeds.length > 0 && <th scope="col">AP 시드 평균</th>}
                    <th scope="col">상태</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.key} data-empty={row.found === 'N/A' || undefined}>
                      <th scope="row">{row.model ?? row.label}{row.model && <small>{row.label}</small>}</th>
                      <td className={styles.found}>{row.found}{row.positives && <small>실제 {row.positives} 중</small>}</td>
                      <td>{row.recall}</td><td>{row.precision}</td><td>{row.ap}</td>
                      {seeds.length > 0 && <td>{(row.model && seedMeanAp(allRuns, metrics, row.model, day)?.ap) ?? 'N/A'}</td>}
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
                {scope.k_ratio != null && ` (${day === 'all' ? '기간' : '하루'} 후보의 ${percent(scope.k_ratio)})`}. 모델은 이름 순이에요.
              </p>
            )}
            {thin.length > 0 && (
              <p className={styles.note}>
                {thin.map(shortDay).join(' · ')}은 하루 후보가 {num(minK)}건보다 적어 날짜로는 고르지 않고 「평가 기간 합계」에만 넣었어요.
              </p>
            )}
            {seeds.length > 0 && (
              <p className={styles.note}>
                「AP 시드 평균」은 시드 {seeds.join(' · ')}의 AP를 같은 비중으로 평균한 값이에요(발표 결과표와 같은 방식). 나머지 칸은 고른 시드 값이에요.
              </p>
            )}
            {dataVersionsDiffer(runs) && <p className={styles.warn}>A와 B1의 데이터 버전이 달라서 나란히 비교할 수 없어요.</p>}
            {runs.some((run) => run.scenario === 'C-ref' && run.status !== 'not_run') && (
              <p className={styles.note}>C-ref는 모든 은행 거래로 낸 점수라 참고로만 봐요.</p>
            )}
          </Glass>

          {ks.length > 1 && (
            <Glass title="조사량을 바꾸면 발견 건수" detail={dayLabel(day)}>
              <div className={styles.scroll}>
                <table className={styles.table} aria-label="조사량별 발견 건수">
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
