import type { CaseFacts } from '../../types'
import { CRITERIA } from '../../data/sample'
import { Glass } from '../../ui/Glass'
import styles from './ReportPage.module.css'

/** 거래 사실 요약: CaseFacts · 직전 24시간 집계 · 심사 기준 ①~⑤ · 관련 거래 */
const SOURCE_NOTE = {
  api: 'BE 계산값',
  loading: 'BE에서 읽는 중 · 지금은 화면 계산값',
  error: 'BE에서 못 읽어 화면 계산값',
  sample: '시연 데이터',
} as const

export function CaseFactsPanel({ facts, source = 'sample' }: { facts: CaseFacts; source?: keyof typeof SOURCE_NOTE }) {
  return (
    <Glass
      title="거래 사실 요약"
      detail={`${facts.case_id} · 기준 버전 ${facts.criteria_version} · ${SOURCE_NOTE[source]}`}
    >
      <dl className={styles.facts}>
        <div>
          <dt>거래 · 시각</dt>
          <dd className={styles.strong}>TX{facts.target.tx_id} · {facts.tx_time.replace('T', ' ').slice(0, 16)}</dd>
        </div>
        <div>
          <dt>계좌 흐름</dt>
          <dd className={styles.strong}>{facts.target.sender} → {facts.target.receiver}</dd>
        </div>
        <div>
          <dt>거래 금액 (USD 환산)</dt>
          <dd className={styles.strong}>
            {facts.target.amount_usd.toLocaleString('en-US')} USD ({facts.target.payment_format})
          </dd>
        </div>
        <div>
          <dt>위험 점수 · 일별 순위</dt>
          <dd className={styles.score}>{facts.score.toFixed(2)} <small>(#{facts.rank_in_day})</small></dd>
        </div>
        <div>
          <dt>데이터 기준 시각</dt>
          <dd>{facts.as_of.replace('T', ' ')}</dd>
        </div>
        <div>
          <dt>직전 24시간 집계</dt>
          <dd>
            입금 {(facts.aggregates.sender_in_24h_usd_sum ?? 0).toLocaleString('en-US')} / 출금{' '}
            {(facts.aggregates.sender_out_24h_usd_sum ?? 0).toLocaleString('en-US')} USD
          </dd>
        </div>
      </dl>

      <h3 className={styles.subhead}>심사 기준 ①~⑤</h3>
      <ul className={styles.criteria}>
        {facts.criteria.map((cr) => {
          const state = cr.met === true ? 'met' : cr.met === null ? 'unknown' : 'unmet'
          const badge = cr.met === true ? '해당' : cr.met === null ? '판단 불가' : '미해당'
          return (
            <li key={cr.id} data-state={state}>
              <span className={styles.badge}>{badge}</span>
              <span>{cr.id}. {CRITERIA[cr.id]}</span>
              <small>{Object.entries(cr.values).map(([k, v]) => `${k}=${v}`).join(', ')}</small>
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
                <span>{rel.tx.sender} → {rel.tx.receiver} ({rel.tx.amount_usd.toLocaleString('en-US')} USD)</span>
                <span className={styles.note}>{rel.relation}</span>
                {rel.after_target && (
                  <span className={styles.afterTag} title="tx_time 이후 사후 거래 — 심사 기준 해당 근거로 사용하지 않음">
                    after_target (기준 근거 제외)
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
