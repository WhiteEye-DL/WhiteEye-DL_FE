import { useMemo } from 'react'
import type { CSSProperties } from 'react'
import type { Row } from '../../api'
import type { OutOfListRuleAlert, UnifiedCase } from '../../types'
import { demoOpsSource } from '../ops/opsSource'
import type { OpsSource } from '../ops/opsSource'
import { GazeLane } from './GazeLane'
import { PipelineBand } from './PipelineBand'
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

export function FlowOverview({ replay, savedOpinions, onOpenCase, presenting = false, source = demoOpsSource }: {
  replay: Replay
  savedOpinions: number
  onOpenCase: (entryId: string) => void
  presenting?: boolean
  source?: OpsSource
}) {
  const { day, minute, speed, cases, outOfListRules } = replay
  const playing = replay.playing && minute < 1440
  const reviewRows = useMemo(() => cases.map((row) => toReplayRow(row, day)), [cases, day])
  const alertRows = useMemo(() => outOfListRules.map((row) => toReplayRow(row, day)), [outOfListRules, day])
  const visibleCases = reviewRows.filter((entry) => entry.candidate.minute <= minute)
  const visibleAlerts = alertRows.filter((entry) => entry.candidate.minute <= minute)
  const aiOnly = visibleCases.filter((entry) => entry.rule_hits.length === 0)
  const riskPassing = playing && aiOnly.some((entry) => minute - entry.candidate.minute <= speed * 1.5)

  return (
    <div
      className={styles.overview}
      data-playing={playing}
      data-presenting={presenting}
      data-risk-passing={riskPassing}
      style={{ '--stream-speed': Math.max(.35, 12 / speed) + 's' } as CSSProperties}
    >
      {!presenting && (
        <PipelineBand
          dayLabel={replay.dayLabel}
          metrics={source.snapshot({ ...replay, playing })}
          savedOpinions={savedOpinions}
        />
      )}
      <GazeLane
        visibleCases={visibleCases}
        visibleAlerts={visibleAlerts}
        aiOnlyCount={aiOnly.length}
        processed={replay.processed}
        minute={minute}
        speed={speed}
        playing={playing}
        onOpenCase={onOpenCase}
      />
    </div>
  )
}
