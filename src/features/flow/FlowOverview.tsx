import { useMemo } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { Row } from '../../api'
import { hhmm, usd } from '../../data/sample'
import type { OutOfListRuleAlert, UnifiedCase } from '../../types'
import { Glass } from '../../ui/Glass'
import { demoOpsSource } from '../ops/opsSource'
import type { OpsSource } from '../ops/opsSource'
import { PipelineBand } from './PipelineBand'
import { Radar } from './Radar'
import { toReplayRow } from './replayRows'
import styles from './FlowOverview.module.css'

type Replay = {
  day: string
  dayLabel: string
  minute: number
  speed: number
  playing: boolean
  processed: number
  cases: readonly (UnifiedCase | Row)[]
  outOfListRules: readonly (OutOfListRuleAlert | Row)[]
}

const noReviews: ReadonlySet<string> = new Set()
const fmt = (n: number) => n.toLocaleString('ko-KR')
const share = (part: number, total: number) => (total ? part / total * 100 : 0) + '%'

export function FlowOverview({ replay, savedOpinions, reviewed = noReviews, alertIds = noReviews, onOpenCase, presenting = false, source = demoOpsSource, feed, chart }: {
  replay: Replay
  savedOpinions: number
  reviewed?: ReadonlySet<string>
  alertIds?: ReadonlySet<string>
  onOpenCase: (entryId: string) => void
  presenting?: boolean
  source?: OpsSource
  feed?: ReactNode
  chart?: ReactNode
}) {
  const { day, minute, speed, cases, outOfListRules } = replay
  const playing = replay.playing && minute < 1440
  const reviewRows = useMemo(() => cases.map((row) => toReplayRow(row, day)), [cases, day])
  const alertRows = useMemo(() => outOfListRules.map((row) => toReplayRow(row, day)), [outOfListRules, day])
  const visibleCases = reviewRows.filter((entry) => entry.candidate.minute <= minute)
  const visibleAlerts = alertRows.filter((entry) => entry.candidate.minute <= minute)
  const aiOnly = visibleCases.filter((entry) => entry.rule_hits.length === 0)
  const waiting = visibleCases.filter((entry) => !reviewed.has(entry.case_id))
    .sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity) || (a.rank ?? Infinity) - (b.rank ?? Infinity))

  return (
    <div className={styles.overview} data-playing={playing} data-presenting={presenting}
      style={{ '--stream-speed': Math.max(.35, 12 / speed) + 's' } as CSSProperties}>
      <div className={styles.dashboard} data-feed={!!feed && !presenting}>
        {feed && !presenting && <div className={styles.feed}>{feed}</div>}
        <div className={styles.radarPanel}>
          <Radar cases={visibleCases} alerts={visibleAlerts} reviewed={reviewed} alertIds={alertIds}
            minute={minute} playing={playing} onPick={onOpenCase} summary={(
              <div className={styles.funnel}>
                <h3>오늘 거래가 어떻게 걸러졌나</h3>
                <dl>
                  <div className={styles.step}>
                    <dt>들어온 거래</dt><dd>{fmt(replay.processed)}</dd>
                    <span className={styles.bar}><i style={{ width: Math.min(100, minute / 1440 * 100) + '%' }} /></span>
                    <small>하루 재생 진도 {Math.floor(Math.min(100, minute / 1440 * 100))}%</small>
                  </div>
                  <div className={styles.step} data-key="true">
                    <dt>검토 목록</dt><dd>{fmt(visibleCases.length)}</dd>
                    <span className={styles.bar}>
                      <i style={{ width: share(visibleCases.length - aiOnly.length, visibleCases.length) }} />
                      <i data-tone="risk" style={{ width: share(aiOnly.length, visibleCases.length) }} />
                    </span>
                    <small><span>규칙도 걸린 거래 {fmt(visibleCases.length - aiOnly.length)}</span><b>AI만 찾은 거래 {fmt(aiOnly.length)}</b></small>
                  </div>
                  <div className={styles.step}>
                    <dt>검토 끝</dt><dd>{fmt(visibleCases.length - waiting.length)}<span> / {fmt(visibleCases.length)}</span></dd>
                    <span className={styles.bar}><i style={{ width: share(visibleCases.length - waiting.length, visibleCases.length) }} /></span>
                    <small><span>목록 밖 규칙 경보 {fmt(visibleAlerts.length)}</span><span>오늘 검토의 보조 탭에서 확인</span></small>
                  </div>
                </dl>
              </div>
          )} />
        </div>
        <div className={styles.queuePanel}>
          <Glass title="검토 대기열" detail={fmt(waiting.length) + '건 · 위험 점수 순'}>
            <div className={styles.queueList}>
              {waiting.map((entry, index) => (
                <button type="button" key={entry.id} className={styles.queueCard} onClick={() => onOpenCase(entry.id)}
                  aria-label={entry.name + ' 거래 상세 보기'}>
                  <span className={styles.cardRank}>{index + 1}</span>
                  <span className={styles.cardAmount}>{usd(entry.candidate.usd)}</span>
                  <strong>{entry.score?.toFixed(2) ?? '—'}</strong>
                  <span className={styles.cardMeta}>
                    {hhmm(entry.candidate.minute)}
                    {entry.rule_hits.length ? entry.rule_hits.map((rule) => (
                      <span key={rule.rule_id} title={rule.reason_text} className={styles.ruleBadge}>{rule.rule_id}</span>
                    )) : <span className={styles.aiBadge}>AI만</span>}
                  </span>
                  <span className={styles.meter}><i style={{ width: Math.min(100, Math.max(0, (entry.score ?? 0) / 4 * 100)) + '%' }} /></span>
                </button>
              ))}
              {!waiting.length && <p className={styles.empty}>검토할 거래가 아직 없어요.</p>}
            </div>
          </Glass>
        </div>
        {chart && !presenting && <div className={styles.chart}>{chart}</div>}
      </div>
      {!presenting && (
        <PipelineBand dayLabel={replay.dayLabel} metrics={source.snapshot({ ...replay, playing })}
          savedOpinions={savedOpinions} />
      )}
    </div>
  )
}
