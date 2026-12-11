import { Glass } from '../../ui/Glass'
import { REVIEW_TARGET_SECONDS } from './opsSource'
import type { OpsSnapshot } from './opsSource'
import styles from './PipelineBand.module.css'

export function PipelineBand({ dayLabel, metrics, savedOpinions }: {
  dayLabel: string
  metrics: OpsSnapshot
  savedOpinions: number
}) {
  const p95 = metrics.reviewP95.at(-1) ?? 0
  const number = (value: number) => value.toLocaleString('ko-KR')
  const stages = [
    { title: '거래 원본', detail: dayLabel, label: '초당 거래', value: number(metrics.throughput.at(-1) ?? 0) + '건' },
    { title: 'transactions', detail: 'Kafka 토픽', label: '쌓인 메시지', value: number(metrics.transactionLag.at(-1) ?? 0), kind: 'kafka' },
    { title: '점수 붙이기', detail: 'scorer', label: '틱 p95', value: metrics.scorerP95.toFixed(2) + '초', kind: 'selected' },
    { title: 'alerts', detail: 'Kafka 토픽', label: '쌓인 메시지', value: number(metrics.alertLag), kind: 'kafka' },
    { title: 'API · 화면', detail: 'FastAPI → React', label: '의견 저장 p95', value: (p95 * 1000).toFixed(0) + 'ms', warning: p95 > REVIEW_TARGET_SECONDS },
    { title: '기록', detail: 'audit', label: '저장된 의견', value: number(savedOpinions) + '건' },
  ]

  return (
    <Glass title="파이프라인" detail="거래가 지나가는 길" source="Prometheus · 시연 데이터">
      <p className={styles.lead}>과거 거래가 Kafka를 거쳐 점수가 붙고 화면과 기록에 닿기까지, 단계마다 지금 상태를 보여 줘요.</p>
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
