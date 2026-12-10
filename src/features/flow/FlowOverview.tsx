import type { CSSProperties } from 'react'
import type { OutOfListRuleAlert, UnifiedCase } from '../../types'
import { Glass } from '../../ui/Glass'
import { EyeMark } from '../../ui/WhiteEye'
import { demoOpsSource, REVIEW_TARGET_SECONDS } from '../ops/opsSource'
import type { OpsSource } from '../ops/opsSource'
import styles from './FlowOverview.module.css'

type Replay = {
  dayLabel: string
  minute: number
  speed: number
  playing: boolean
  processed: number
  cases: UnifiedCase[]
  outOfListRules: OutOfListRuleAlert[]
}

export function FlowOverview({ replay, savedOpinions, onOpenCase, source = demoOpsSource }: {
  replay: Replay
  savedOpinions: number
  onOpenCase: (caseId: string) => void
  source?: OpsSource
}) {
  const active = replay.playing && replay.minute < 1440
  const metrics = source.snapshot({ ...replay, playing: active })
  const p95 = metrics.reviewP95.at(-1) ?? 0
  const number = (value: number) => value.toLocaleString('ko-KR')
  const stages = [
    { title: '거래 원본', detail: replay.dayLabel, label: '초당 거래', value: number(metrics.throughput.at(-1) ?? 0) + '건' },
    { title: 'transactions', detail: 'Kafka 토픽', label: '쌓인 메시지', value: number(metrics.transactionLag.at(-1) ?? 0), kind: 'kafka' },
    { title: '점수 붙이기', detail: 'scorer', label: '틱 p95', value: metrics.scorerP95.toFixed(2) + '초', kind: 'selected' },
    { title: 'alerts', detail: 'Kafka 토픽', label: '쌓인 메시지', value: number(metrics.alertLag), kind: 'kafka' },
    { title: 'API · 화면', detail: 'FastAPI → React', label: '의견 저장 p95', value: (p95 * 1000).toFixed(0) + 'ms', warning: p95 > REVIEW_TARGET_SECONDS },
    { title: '기록', detail: 'audit', label: '저장된 의견', value: number(savedOpinions) + '건' },
  ]

  const visibleCases = replay.cases.filter((entry) => entry.candidate.minute <= replay.minute)
  const visibleAlerts = replay.outOfListRules.filter((entry) => entry.minute <= replay.minute)
  const plottedCases = [...visibleCases].sort((a, b) => a.candidate.minute - b.candidate.minute).slice(-12)
  const plottedAlerts = [...visibleAlerts].sort((a, b) => a.minute - b.minute).slice(-12)
  const position = (index: number, size: number) => 59 + ((index + 1) / (size + 1)) * 39

  return (
    <div className={styles.overview} data-playing={active} style={{ '--stream-speed': Math.max(.35, 12 / replay.speed) + 's' } as CSSProperties}>
      <Glass title="파이프라인" detail="거래가 지나가는 길" source="Prometheus · 시연 데이터">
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
      <Glass title="시선">
        <div className={styles.gaze}>
          <div className={styles.lanes} aria-label="처리한 거래와 검토 목록의 흐름">
            <span className={styles.incoming}>들어오는 거래</span>
            <span className={styles.upperLabel}>오늘 검토 목록</span>
            <span className={styles.lowerLabel}>목록 밖 규칙 경보</span>
            <div className={styles.beam} aria-hidden="true"><EyeMark /></div>
            {active && Array.from({ length: Math.min(12, Math.ceil(replay.processed / 1000)) }, (_, index) => (
              <span className={styles.particle} key={index} aria-hidden="true" style={{ '--index': index, top: (38 + index % 5 * 6) + '%' } as CSSProperties} />
            ))}
            {plottedCases.map((entry, index) => (
              <button
                key={entry.id}
                type="button"
                className={styles.caseDot}
                data-ai-only={entry.rule_hits.length === 0}
                style={{ left: position(index, plottedCases.length) + '%' }}
                onClick={() => onOpenCase(entry.case_id)}
                title={entry.name}
                aria-label={entry.name + ' 오늘 검토 열기'}
              />
            ))}
            {plottedAlerts.map((entry, index) => (
              <span key={entry.id} title={entry.rule_hits.map((rule) => rule.rule_id).join(', ')} className={styles.ruleDot} style={{ left: position(index, plottedAlerts.length) + '%' }} />
            ))}
          </div>
          <dl className={styles.tally}>
            <div><dt>지나간 거래</dt><dd>{number(replay.processed)}</dd></div>
            <div><dt>오늘 검토 목록</dt><dd>{number(visibleCases.length)}</dd></div>
            <div><dt>목록 밖 규칙 경보</dt><dd>{number(visibleAlerts.length)}</dd></div>
          </dl>
        </div>
      </Glass>
    </div>
  )
}
