import { useMemo, useState } from 'react'
import { hhmm, usd } from '../../data/sample'
import { formatLabel } from '../../ui/plainText'
import { Glass } from '../../ui/Glass'
import { FlowGraph3D } from '../flow/FlowGraph3D'
import { dataVersionsDiffer, defaultSeed, pickSeed, seedOptions, STATUS_LABEL, useCaseResearch } from '../live/research'
import { BANK_DAY_FACTS, bankOf, CASE_TXNS, SAMPLE_DAY, SAMPLE_RANKS, TARGET_ID, VIEW_BANK, visibleTo } from './sampleCase'
import styles from './ComparePage.module.css'

type View = 'bank' | 'full'

const VIEWS: { key: View; label: string; note: string }[] = [
  { key: 'bank', label: `${VIEW_BANK.padStart(3, '0')} 은행 시야`, note: '이 은행이 보내거나 받은 거래만' },
  { key: 'full', label: '전체 참고', note: '연구용 · 모든 은행 거래' },
]

const shortDay = `${Number(SAMPLE_DAY.slice(5, 7))}/${Number(SAMPLE_DAY.slice(8))}`
const bankLabel = (account: string) => bankOf(account).padStart(3, '0') + ' 은행'

/**
 * 같은 사례 비교(S2). 시연 은행 001의 9/9 검토 목록 1위 거래를 은행 한 곳의 시야와 연구용 전체 시야로 바꿔 보며
 * 은행이 놓치는 구간을 보여 준다. 순위는 메인 실험(전체 은행 통합 학습 · 001 시야 평가) 네 모델의 001 후보 안 순위다.
 */
export function ComparePage() {
  const [view, setView] = useState<View>('bank')
  const target = CASE_TXNS.find((t) => t.id === TARGET_ID)!
  const bank = VIEW_BANK
  const hiddenIds = useMemo(() => new Set(CASE_TXNS.filter((t) => !visibleTo(bank, t)).map((t) => t.id)), [bank])
  const shown = CASE_TXNS.length - hiddenIds.size
  const onward = CASE_TXNS.filter((t) => t.from === target.to && t.minute > target.minute)
  const onwardTo = [...new Set(onward.map((t) => t.to))]
  const lastOnward = onward.at(-1)
  const bankName = bank.padStart(3, '0') + ' 은행'
  // 순위 칸: BE 연구 결과(읽기 전용)를 먼저 쓰고, 없으면 시연 값(같은 점수 파일의 시드 42 순위)으로
  const research = useCaseResearch(target.id, SAMPLE_DAY, bank.padStart(3, '0'))
  const seeds = research.source === 'api' ? seedOptions(research.runs) : []
  const [pickedSeed, setSeed] = useState<number | null>(null)
  const seed = pickedSeed !== null && seeds.includes(pickedSeed) ? pickedSeed : defaultSeed(seeds)
  const shownRuns = research.source === 'api' ? pickSeed(research.runs, seed) : []
  // 순위 줄은 run_id로 묶음과 이어져 있어, 고른 시드의 묶음 줄만 남긴다(묶음이 없는 조건의 「미실행」 줄은 그대로)
  const shownIds = new Set(shownRuns.map((run) => run.run_id))
  const allIds = new Set(research.source === 'api' ? research.runs.map((run) => run.run_id) : [])
  const cells = research.source === 'api' ? research.cells.filter((cell) => !allIds.has(cell.key) || shownIds.has(cell.key)) : []
  // 순위는 모두 001 관여 후보 안의 순위(시연 값도 같은 분모)
  const candidates = research.source === 'api' ? research.candidates : BANK_DAY_FACTS.candidates
  const rankScope = `${bank.padStart(3, '0')} 관여 후보${candidates === null ? '' : ` ${candidates.toLocaleString('en-US')}건`} 중`

  return (
    <section className={styles.page}>
      <div className={styles.toolbar}>
        <div className={styles.views} role="radiogroup" aria-label="보는 시야">
          {VIEWS.map((v) => (
            <button key={v.key} type="button" role="radio" aria-checked={view === v.key} onClick={() => setView(v.key)}>
              <strong>{v.label}</strong><small>{v.note}</small>
            </button>
          ))}
        </div>
        <p className={styles.draft}>
          {SAMPLE_DAY} 검토 목록 1위 거래 ·{' '}
          {research.source === 'api'
            ? `연구 결과 ${shownRuns.length}묶음 · ` + [...new Set(shownRuns.map((r) => STATUS_LABEL[r.status]))].join(' · ')
            : '순위는 시연 값'}
        </p>
      </div>

      <div className={styles.grid}>
        <Glass title={view === 'bank' ? `${bankName}이 보는 흐름` : '연구용 전체 흐름'}
          detail={view === 'bank' ? `보이는 거래 ${shown}건 · 안 보이는 거래 ${hiddenIds.size}건` : `거래 ${CASE_TXNS.length}건 모두`}>
          <div className={styles.graph}>
            <FlowGraph3D key={view} candidate={target} transactions={CASE_TXNS}
              hidden={view === 'bank' ? hiddenIds : undefined}
              hiddenNote={`${bankName}이 보내지도 받지도 않은 거래라 이 은행 기록에는 없어요`} />
          </div>
        </Glass>

        <div className={styles.side}>
          <Glass title="기준 거래">
            <dl className={styles.facts}>
              <dt>시각</dt><dd>{SAMPLE_DAY} {hhmm(target.minute)}</dd>
              <dt>보낸 계좌</dt><dd>{target.from} <small>{bankName} 고객</small></dd>
              <dt>받은 계좌</dt><dd>{target.to} <small>다른 은행({bankLabel(target.to)})</small></dd>
              <dt>금액 · 방식</dt><dd>{usd(target.usd)} · {formatLabel(target.format)}</dd>
            </dl>
          </Glass>

          <Glass title="검토 순위" detail={rankScope}>
            {seeds.length > 0 && (
              <div className={styles.seeds} role="radiogroup" aria-label="학습 시드">
                <span>시드</span>
                {seeds.map((item) => (
                  <button key={item} type="button" role="radio" aria-checked={item === seed} onClick={() => setSeed(item)}>{item}</button>
                ))}
              </div>
            )}
            <table className={styles.ranks}>
              <thead><tr><th scope="col">모델</th><th scope="col">순위</th><th scope="col">상태</th></tr></thead>
              {research.source === 'api' ? (
                <tbody>
                  {cells.map((cell) => (
                    <tr key={cell.key} data-on={cell.model?.includes('(Ours)') || undefined}>
                      <th scope="row">{cell.model ?? cell.label}{cell.model && <small className={styles.global}>{cell.label}</small>}</th>
                      <td>
                        {cell.rank}
                        {cell.global && <small className={styles.global}>전체 {cell.global}</small>}
                        {cell.inTopK !== null && <small className={styles.global}>상위 {cell.k} {cell.inTopK ? '안' : '밖'}</small>}
                      </td>
                      <td><span className={styles.status} data-state={cell.state}>{cell.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              ) : (
                <tbody>
                  {SAMPLE_RANKS.map((item) => (
                    <tr key={item.model} data-on={item.model.includes('(Ours)') || undefined}>
                      <th scope="row">{item.model}<small className={styles.global}>시드 42</small></th>
                      <td>{item.rank.toLocaleString('en-US')}위</td>
                      <td><span className={styles.status} data-state="ref">시연 값</span></td>
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
            {research.source === 'api' ? (
              <p className={styles.note}>
                서버 연구 결과에서 읽은 값이에요(순위는 {bankName} 관여 후보 안, 전체 은행 통합 학습 · {bankName} 시야 평가). 「예비」는 바뀔 수 있어요.
                {' '}「결과 없음」은 그 결과 파일에 이 거래 행이 없다는 뜻이에요.
                {dataVersionsDiffer(research.runs) && <b role="status"> A와 B1의 데이터 버전이 달라서 나란히 비교할 수 없어요.</b>}
              </p>
            ) : (
              <p className={styles.note} role="status">
                {research.source === 'loading' ? '연구 결과를 읽는 중이에요.' : `시연 값이에요 — ${research.reason}.`}
                {' '}발표 결과표와 같은 점수 파일의 시드 42 순위예요.
              </p>
            )}
          </Glass>

          <Glass title={view === 'bank' ? `${bankName}이 모르는 것` : '전체 시야에서 더 보이는 것'}>
            <ul className={styles.gaps}>
              <li>받은 계좌가 {onward.length ? `${Math.round((lastOnward!.minute - target.minute) / 6) / 10}시간 안에 ${onwardTo.length}개 계좌로 ${onward.length}번 다시 보냈어요` : '다시 보낸 기록이 없어요'}</li>
              <li>받은 계좌로 다른 곳에서 들어온 돈 {CASE_TXNS.filter((t) => t.to === target.to && t.id !== target.id).length}건</li>
              <li>검토 기준 ⑤ 여러 계좌에서 모임과 ③ 연쇄 이동은 받은 계좌가 다른 은행이라 {bankName} 시야에서 「판단 불가」예요. ① 분산 송금 · ② 입금 후 송금 · ④ 금액 급증은 해당이에요</li>
            </ul>
            {view === 'bank' && <p className={styles.note}>점선 · 물음표는 이 은행 기록에 없는 거래와 계좌예요. 「전체 참고」로 바꾸면 드러나요.</p>}
          </Glass>

          <Glass title={`${shortDay} 하루 ${bankName}`} detail="원본에서 센 값">
            <dl className={styles.facts}>
              <dt>보낸 거래</dt><dd>{BANK_DAY_FACTS.sent.toLocaleString('en-US')}건</dd>
              <dt>받은 거래</dt><dd>{BANK_DAY_FACTS.received.toLocaleString('en-US')}건</dd>
              <dt>검토 후보</dt><dd>{BANK_DAY_FACTS.candidates.toLocaleString('en-US')}건 <small>보내거나 받은 거래 · 하루 검토 {BANK_DAY_FACTS.k}건</small></dd>
            </dl>
            <p className={styles.note}>자기 계좌끼리 옮긴 거래는 보낸 거래와 받은 거래에 모두 들어가서, 두 수를 더하면 후보 수보다 커요.</p>
          </Glass>
        </div>
      </div>
    </section>
  )
}
