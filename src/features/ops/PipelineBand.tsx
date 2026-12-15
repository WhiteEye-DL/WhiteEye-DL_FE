import { Glass } from '../../ui/Glass'
import { REVIEW_TARGET_SECONDS } from './opsSource'
import type { OpsSnapshot } from './opsSource'
import styles from './PipelineBand.module.css'

export function PipelineBand({ dayLabel, metrics, savedOpinions, source = 'Prometheus · 시연 데이터' }: {
  dayLabel: string
  /** 값 출처 표시 */
  source?: string
  metrics: OpsSnapshot
  /** BE를 못 읽으면 null */
  savedOpinions: number | null
}) {
  const p95 = metrics.reviewP95.at(-1) ?? null
  /** 값이 없으면 단위 없이 「—」 */
  const number = (value: number | null | undefined, unit = '') => (value == null ? '—' : value.toLocaleString('ko-KR') + unit)
  const stages = [
    { title: '거래 원본', detail: dayLabel, label: '초당 거래', value: number(metrics.throughput.at(-1), '건') },
    { title: 'transactions', detail: 'Kafka 토픽', label: '쌓인 메시지', value: number(metrics.transactionLag.at(-1)), kind: 'kafka' },
    { title: '점수 붙이기', detail: 'scorer', label: '점수 계산 시간', value: metrics.scorerP95 === null ? '—' : metrics.scorerP95.toFixed(2) + '초', kind: 'selected' },
    { title: 'alerts', detail: 'Kafka 토픽', label: '쌓인 메시지', value: number(metrics.alertLag), kind: 'kafka' },
    { title: 'API · 화면', detail: 'FastAPI → React', label: '의견 저장 시간', value: p95 === null ? '—' : (p95 * 1000).toFixed(0) + 'ms', warning: p95 !== null && p95 > REVIEW_TARGET_SECONDS },
    { title: '기록', detail: 'audit', label: '저장된 의견', value: number(savedOpinions, '건') },
  ]

  return (
    <Glass title="파이프라인" detail="거래가 지나가는 길" source={source}>
      <ol className={styles.stages}>
        {stages.map((stage) => (
          <li key={stage.title} data-kind={stage.kind}>
            <div className={styles.stage}>
              <strong>{stage.title}</strong>
              <small>{stage.detail}</small>
            </div>
            <strong className={styles.metric} data-warning={stage.warning}>{stage.value}</strong>
            <small>{stage.label}</small>
          </li>
        ))}
      </ol>
    </Glass>
  )
}
