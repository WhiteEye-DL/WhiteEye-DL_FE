import type { CSSProperties } from 'react'
import type { ReplayRowView } from './replayRows'
import { Glass } from '../../ui/Glass'
import { EyeMark } from '../../ui/WhiteEye'
import styles from './FlowOverview.module.css'

export function GazeLane({ visibleCases, visibleAlerts, aiOnlyCount, processed, minute, speed, playing, onOpenCase }: {
  visibleCases: ReplayRowView[]
  visibleAlerts: ReplayRowView[]
  aiOnlyCount: number
  processed: number
  minute: number
  speed: number
  playing: boolean
  onOpenCase: (entryId: string) => void
}) {
  const number = (value: number) => value.toLocaleString('ko-KR')
  const plottedCases = [...visibleCases].sort((a, b) => a.candidate.minute - b.candidate.minute).slice(-12)
  const plottedAlerts = [...visibleAlerts].sort((a, b) => a.candidate.minute - b.candidate.minute).slice(-12)
  const position = (index: number, size: number) => 59 + ((index + 1) / (size + 1)) * 39

  return (
    <Glass tone="dark" title="시선" detail="거래가 흰 눈을 지나면 검토 목록과 규칙 경보로 갈라집니다">
      <div className={styles.gaze}>
        <div className={styles.lanes} aria-label="처리한 거래와 검토 목록의 흐름">
          <span className={styles.incoming}>들어오는 거래</span>
          <span className={styles.upperLabel}>오늘 검토 목록</span>
          <span className={styles.lowerLabel}>목록 밖 규칙 경보</span>
          <div className={styles.beam} aria-hidden="true"><EyeMark /></div>
          {playing && Array.from({ length: Math.min(12, Math.ceil(processed / 1000)) }, (_, index) => (
            <span className={styles.particle} key={index} aria-hidden="true" style={{ '--index': index, top: (38 + index % 5 * 6) + '%' } as CSSProperties} />
          ))}
          {plottedCases.map((entry, index) => (
            <button
              key={entry.id}
              type="button"
              className={styles.caseDot}
              data-ai-only={entry.rule_hits.length === 0}
              data-arriving={playing && minute - entry.candidate.minute <= speed * 1.1}
              style={{
                left: position(index, plottedCases.length) + '%',
                '--arrival-offset': (58 - position(index, plottedCases.length)) + 'cqw',
              } as CSSProperties}
              onClick={() => onOpenCase(entry.id)}
              title={entry.name}
              aria-label={entry.name + ' 오늘 검토 열기'}
            />
          ))}
          {plottedAlerts.map((entry, index) => (
            <span key={entry.id} title={entry.rule_hits.map((rule) => rule.rule_id).join(', ')} className={styles.ruleDot} style={{ left: position(index, plottedAlerts.length) + '%' }} />
          ))}
        </div>
        <dl className={styles.tally}>
          <div><dt>지나간 거래</dt><dd>{number(processed)}</dd></div>
          <div>
            <dt>오늘 검토 목록</dt><dd>{number(visibleCases.length)}</dd>
            {aiOnlyCount > 0 && <dd className={styles.aiCount}>AI만 찾은 거래 {number(aiOnlyCount)}건</dd>}
          </div>
          <div><dt>목록 밖 규칙 경보</dt><dd>{number(visibleAlerts.length)}</dd></div>
        </dl>
      </div>
    </Glass>
  )
}
