import { useMemo, useState } from 'react'
import { hhmm, usd } from '../../data/sample'
import { formatLabel } from '../../ui/plainText'
import { Glass } from '../../ui/Glass'
import { FlowGraph3D } from '../flow/FlowGraph3D'
import { dataVersionsDiffer, STATUS_LABEL, useCaseResearch } from '../live/research'
import { BANK_DAY_FACTS, CASE_TXNS, DAY_TOTAL, SAMPLE_DAY, TARGET_ID, VIEW_BANK, visibleTo } from './sampleCase'
import styles from './ComparePage.module.css'

type View = 'bank' | 'full'

const VIEWS: { key: View; label: string; note: string }[] = [
  { key: 'bank', label: `${VIEW_BANK.padStart(3, '0')} 은행 시야 (A)`, note: '이 은행이 보내거나 받은 거래만' },
  { key: 'full', label: '전체 참고 (C-ref)', note: '연구용 · 모든 은행 거래' },
]

/**
 * 같은 사례 비교(S2) 시안. 같은 거래를 은행 한 곳의 시야와 연구용 전체 시야로 바꿔 보며
 * 은행이 놓치는 구간을 보여 준다. 순위는 기존 전체 시야 모델(C-ref)만 있고 A · B는 실험 전이라 비워 둔다.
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
  // 순위 칸: BE 연구 결과(읽기 전용)를 먼저 쓰고, 없으면 시연 값(C-ref만)으로
  const research = useCaseResearch(target.id, SAMPLE_DAY, bank.padStart(3, '0'))
  // API 순위는 은행 관여 후보 안의 순위, 시연 값(C-ref)은 하루 전체 거래 안의 순위라 분모가 다르다
  const rankScope = research.source === 'api'
    ? `${bank.padStart(3, '0')} 관여 후보${research.candidates === null ? '' : ` ${research.candidates.toLocaleString('en-US')}건`} 중`
    : `하루 ${DAY_TOTAL.toLocaleString('en-US')}건 중`
  const unknown = research.source === 'unavailable' && research.failed ? '확인 못 함' : '미실행'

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
          시안 · {SAMPLE_DAY} 샘플 거래 ·{' '}
          {research.source === 'api'
            ? '연구 결과 묶음 ' + research.runs.map((r) => `${r.scenario} ${r.model_id} ${STATUS_LABEL[r.status]}`).join(' · ')
            : '결과 수치는 실험 뒤 채워요'}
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
              <dt>받은 계좌</dt><dd>{target.to} <small>다른 은행</small></dd>
              <dt>금액 · 방식</dt><dd>{usd(target.usd)} · {formatLabel(target.format)}</dd>
            </dl>
          </Glass>

          <Glass title="검토 순위" detail={rankScope}>
            <table className={styles.ranks}>
              <thead><tr><th scope="col">조건</th><th scope="col">순위</th><th scope="col">상태</th></tr></thead>
              {research.source === 'api' ? (
                <tbody>
                  {research.cells.map((cell) => (
                    <tr key={cell.key} data-on={cell.scenario === 'C-ref' || undefined}>
                      <th scope="row">{cell.label}{cell.model && <small className={styles.global}>{cell.model}</small>}</th>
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
                  <tr><th scope="row">A · 은행 시야 모델</th><td>N/A</td><td><span className={styles.status}>{unknown}</span></td></tr>
                  <tr><th scope="row">B1 · 통계 1개 공유</th><td>N/A</td><td><span className={styles.status}>{unknown}</span></td></tr>
                  <tr data-on="true"><th scope="row">C-ref · 기존 전체 시야</th><td>{target.rank.toLocaleString('en-US')}위</td><td><span className={styles.status} data-state="ref">참고</span></td></tr>
                </tbody>
              )}
            </table>
            {research.source === 'api' ? (
              <p className={styles.note}>
                서버 연구 결과에서 읽은 값이에요(순위는 {bankName} 관여 후보 안). 「예비」는 바뀔 수 있어요.
                {' '}「결과 없음」은 그 결과 파일에 이 거래 행이 없다는 뜻이에요.
                {dataVersionsDiffer(research.runs) && <b role="status"> A와 B1의 데이터 버전이 달라서 나란히 비교할 수 없어요.</b>}
              </p>
            ) : (
              <p className={styles.note} role="status">
                {research.source === 'loading' ? '연구 결과를 읽는 중이에요.' : `시연 값이에요 — ${research.reason}.`}
                {' '}하루 검토량 {BANK_DAY_FACTS.k}건 기준이면 C-ref에서도 목록 밖이에요.
              </p>
            )}
          </Glass>

          <Glass title={view === 'bank' ? `${bankName}이 모르는 것` : '전체 시야에서 더 보이는 것'}>
            <ul className={styles.gaps}>
              <li>받은 계좌가 {onward.length ? `${Math.round((lastOnward!.minute - target.minute) / 6) / 10}시간 안에 ${onwardTo.length}개 계좌로 ${onward.length}번 다시 보냈어요` : '다시 보낸 기록이 없어요'}</li>
              <li>받은 계좌로 다른 곳에서 들어온 돈 {CASE_TXNS.filter((t) => t.to === target.to && t.id !== target.id).length}건</li>
              <li>규칙 ⑤ 여러 곳에서 모임은 받은 계좌가 다른 은행이라 {bankName} 시야에서 「판단 불가」예요. 규칙 ③ 연쇄 이동은 「아님」이에요</li>
            </ul>
            {view === 'bank' && <p className={styles.note}>점선 · 물음표는 이 은행 기록에 없는 거래와 계좌예요. 「전체 참고」로 바꾸면 드러나요.</p>}
          </Glass>

          <Glass title={`9/7 하루 ${bankName}`} detail="샘플 전체에서 센 값">
            <dl className={styles.facts}>
              <dt>보낸 거래</dt><dd>{BANK_DAY_FACTS.sent.toLocaleString('en-US')}건</dd>
              <dt>받은 거래</dt><dd>{BANK_DAY_FACTS.received}건</dd>
              <dt>전체 시야 샘플에서 최고 순위</dt><dd>{BANK_DAY_FACTS.bestRank.toLocaleString('en-US')}위 <small>모든 은행 거래 안에서 · 상위 {BANK_DAY_FACTS.k}건 밖</small></dd>
            </dl>
            <p className={styles.note}>이 순위는 예전에 만든 전체 시야 샘플 점수예요. 위 「검토 순위」의 C-ref는 새 연구 결과 파일에서 읽어서, 거기에 「미실행」이라고 나와도 서로 다른 값이에요.</p>
          </Glass>
        </div>
      </div>
    </section>
  )
}
