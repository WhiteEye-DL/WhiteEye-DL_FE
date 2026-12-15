import type { CaseFacts } from '../../types'
import { CRITERIA, CRITERIA_HELP, money } from '../../data/sample'
import { SCORE_HELP, criterionMark, criterionValues, formatLabel, plainAccounts, unknownReason } from '../../ui/plainText'
import { Glass } from '../../ui/Glass'
import styles from './ReportPage.module.css'

/** 거래 사실 요약: CaseFacts · 직전 24시간 집계 · 검토 기준 ①~⑤ · 관련 거래 */
const SOURCE_NOTE = {
  api: '서버 계산값',
  loading: '서버에서 읽는 중 · 지금은 화면 계산값',
  error: '서버에서 못 읽어 화면 계산값',
  sample: '시연 데이터',
} as const

/** 「2022-09-07T13:05:00」 → 「9월 7일 13:05」 */
function dateTime(iso: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})[T ](\d{2}:\d{2})/.exec(iso)
  return m ? `${Number(m[1])}월 ${Number(m[2])}일 ${m[3]}` : iso.replace('T', ' ').slice(0, 16)
}

export function CaseFactsPanel({ facts, source = 'sample' }: { facts: CaseFacts; source?: keyof typeof SOURCE_NOTE }) {
  return (
    <Glass
      title="거래 사실 요약"
      detail={SOURCE_NOTE[source]}
    >
      <dl className={styles.facts}>
        <div>
          <dt>날짜 · 시각</dt>
          <dd className={styles.strong}>{dateTime(facts.tx_time)}</dd>
        </div>
        <div>
          <dt>계좌 흐름</dt>
          <dd className={styles.strong}>{plainAccounts(facts.target.sender)} → {plainAccounts(facts.target.receiver)}</dd>
        </div>
        <div>
          <dt>거래 금액 (달러 환산)</dt>
          <dd className={styles.strong}>
            {money(facts.target.amount_usd)}달러 ({formatLabel(facts.target.payment_format)})
          </dd>
        </div>
        <div>
          <dt>거래 번호</dt>
          <dd>{facts.target.tx_id}</dd>
        </div>
        <div>
          <dt>그날 순위 · 위험 점수</dt>
          <dd className={styles.score} title={SCORE_HELP}>{facts.rank_in_day.toLocaleString('ko-KR')}위 <small>점수 {facts.score.toFixed(2)}</small></dd>
        </div>
        <div>
          <dt>데이터 기준 시각</dt>
          <dd>{facts.as_of.replace('T', ' ')}</dd>
        </div>
        <div>
          <dt>보낸 계좌의 직전 24시간</dt>
          <dd>
            입금 {money(facts.aggregates.sender_in_24h_usd_sum ?? 0)}달러 / 출금{' '}
            {money(facts.aggregates.sender_out_24h_usd_sum ?? 0)}달러
          </dd>
        </div>
      </dl>

      {/* 추적용 내부 ID — 마우스를 올리지 않아도(휴대폰 · 키보드) 펼쳐서 볼 수 있게 */}
      <details className={styles.caseMore}>
        <summary>상세 정보</summary>
        <p>기록 번호 <b>{facts.case_id}</b> <span>문의 · 감사 때 이 건을 찾는 번호</span></p>
        <p>검토 기준 버전 <b>{facts.criteria_version}</b> <span>①~⑤를 판정한 규칙의 버전</span></p>
      </details>

      <h3 className={styles.subhead}>검토 기준 ①~⑤</h3>
      <ul className={styles.criteria}>
        {facts.criteria.map((cr) => {
          const state = cr.met === true ? 'met' : cr.met === null ? 'unknown' : 'unmet'
          const badge = cr.met === true ? '해당' : cr.met === null ? '판단 불가' : '미해당'
          return (
            <li key={cr.id} data-state={state}>
              <span className={styles.badge}>{badge}</span>
              <span>{criterionMark(cr.id)} {CRITERIA[cr.id]}</span>
              {/* 기준 문턱과 이 거래 값을 나란히 — 「받는 계좌 4곳」만 있으면 무슨 숫자인지 알기 어렵다 */}
              <dl className={styles.critLines}>
                <div><dt>기준</dt><dd>{CRITERIA_HELP[cr.id]}</dd></div>
                {criterionValues(cr.values) && <div data-value><dt>이 거래</dt><dd>{criterionValues(cr.values)}</dd></div>}
                {cr.met === null && <div><dt>이유</dt><dd>{unknownReason(cr, facts.view_bank)}</dd></div>}
              </dl>
            </li>
          )
        })}
      </ul>

      {facts.related.length > 0 && (
        <>
          <h3 className={styles.subhead}>관련 거래</h3>
          <ul className={styles.related}>
            {facts.related.map((rel) => (
              <li key={rel.tx.tx_id} data-after={rel.after_target || undefined}>
                <span className={styles.time}>{rel.tx.timestamp.slice(11, 16)}</span>
                <span className={styles.dir}>{rel.direction === 'in' ? '입금' : '출금'}</span>
                <span>{plainAccounts(rel.tx.sender)} → {plainAccounts(rel.tx.receiver)} ({money(rel.tx.amount_usd)}달러)</span>
                <span className={styles.note}>{rel.relation}</span>
                {rel.after_target && (
                  <span className={styles.afterTag} title="지금 보는 거래와 같은 분이거나 그 뒤의 거래라 검토 기준을 판단할 때 쓰지 않았어요">
                    이 거래 뒤에 일어남 · 판단에 안 씀
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Glass>
  )
}
