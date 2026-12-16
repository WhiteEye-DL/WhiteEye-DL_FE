import { grafanaUrl } from '../../app/Shell'
import { Brand } from '../../app/Brand'
import { DAYS } from '../../data/sample'
import { useReviewLog } from '../../store/reviews'
import { Glass } from '../../ui/Glass'
import { AlertResponse, LastIncident } from './IncidentResponse'
import { CloseChecks } from './CloseChecks'
import { PipelineBand } from './PipelineBand'
import { useLiveOps } from '../live/liveOps'
import { FRESHNESS_TARGET_SECONDS, REVIEW_TARGET_SECONDS } from './opsSource'
import { throughputAxisMax } from './throughputAxis'
import styles from './OpsPage.module.css'

const known = (values: (number | null)[]) => values.filter((value) => value !== null)
/** 값이 없으면 「—」 */
const show = (value: number | null) => (value === null ? '—' : String(value))

function Sparkline({ values: all, max: rawMax, warning = false }: { values: (number | null)[]; max: number; warning?: boolean }) {
  const raw = known(all)
  // 값이 하나도 없으면 0으로 보이는 선을 긋지 않는다
  if (!raw.length) return <svg viewBox="0 0 400 80" className={styles.spark} aria-hidden="true" />
  // 값이 하나뿐이면 평평한 선으로(0으로 나누기 방지)
  const values = raw.length >= 2 ? raw : [raw[0], raw[0]]
  const max = rawMax > 0 ? rawMax : 1
  const points = values.map((value, index) => (index * 400 / (values.length - 1)) + ',' + (80 - value / max * 80)).join(' ')
  return (
    <svg viewBox="0 0 400 80" preserveAspectRatio="none" className={styles.spark} aria-hidden="true">
      <polygon points={'0,80 ' + points + ' 400,80'} />
      <polyline points={points} vectorEffect="non-scaling-stroke" className={warning ? styles.over : undefined} />
    </svg>
  )
}

function IrisGauge({ percent }: { percent: number }) {
  return (
    <svg viewBox="0 0 64 64" className={styles.iris} aria-hidden="true">
      <circle cx="32" cy="32" r="26" className={styles.gaugeTrack} />
      <circle cx="32" cy="32" r="26" pathLength="100" strokeDasharray={percent + ' 100'} className={styles.gaugeFill} />
      <path d="M17 32c4-6 9-9 15-9s11 3 15 9c-4 6-9 9-15 9s-11-3-15-9Z" className={styles.gaugeEye} />
    </svg>
  )
}

export function OpsPage() {
  const live = useLiveOps()
  const { snapshot } = live
  const fromProm = live.source === 'prometheus'
  const p95 = snapshot.reviewP95.at(-1) ?? null
  const lag = snapshot.transactionLag.at(-1) ?? null
  const activeCount = snapshot.alerts.filter((alert) => alert.active).length
  // 아는 값에서 문제가 있으면 그 건수를, 문제가 안 보여도 모르는 값이 있으면 「—」
  const reconcileValues = Object.values(snapshot.reconcile)
  const reconcileKnown = known(reconcileValues).reduce((total, value) => total + value, 0)
  const reconcileCount = reconcileKnown === 0 && reconcileValues.includes(null) ? null : reconcileKnown
  const limit = Math.max(1, ...snapshot.delayBuckets.map((bucket) => bucket.count))
  const tps = snapshot.throughput.at(-1) ?? null
  // 빠른 재생에서는 초당 수천 건이 나와 600 고정 눈금을 넘어 선이 칸 밖으로 그려졌다 → 최고값에 맞춰 눈금을 올린다
  const tpsAxisMax = throughputAxisMax(snapshot.throughput)
  const reviews = useReviewLog()
  const savedOpinions = Object.values(reviews).reduce((total, history) => total + history.length, 0)

  return (
    <>
      <header className={styles.topbar}>
        <Brand />
        <h1>운영 상태</h1>
        <p>{fromProm ? '실제 측정값(Prometheus) · Grafana 대시보드와 같은 계산 · 5초마다 새로 읽어요' : '시연용 예시 값 · 5초마다 새로 읽어요'}
          <br /><small>위 지표는 실제 시각 기준 최근 몇 분이에요. 재생하는 거래 날짜별 결과는 「날짜별 마감 점검」에서 봐요.</small></p>
        {live.note && <p className={styles.sourceNote} role="status" title={live.note} data-source={live.stale ? 'sample' : live.source}>{live.note}</p>}
        <div className={styles.actions}>
          <span className={styles.pill} data-active={activeCount > 0}>경보 {activeCount}건 진행 중</span>
          {grafanaUrl && (
            <a className={styles.grafana} href={grafanaUrl} target="_blank" rel="noreferrer">Grafana에서 자세히 ↗</a>
          )}
        </div>
      </header>
      <div className={styles.content}>
        <dl className={styles.kpis} aria-label="주요 운영 지표">
          <div className={styles.kpi}>
            <dt>신선도 오류 예산 남음 · SLO</dt>
            <dd className={styles.value}>{show(snapshot.freshnessBudget)}{snapshot.freshnessBudget !== null && <small>%</small>}</dd>
            <IrisGauge percent={snapshot.freshnessBudget ?? 0} />
            <dd className={styles.state}>처리 99%를 {FRESHNESS_TARGET_SECONDS}초 안에 끝내는 목표</dd>
          </div>
          <div className={styles.kpi}>
            <dt>정합성</dt>
            <dd className={styles.value}>{show(reconcileCount)}{reconcileCount !== null && <small>건</small>}</dd>
            <Sparkline values={reconcileCount === null ? [] : [0, 0]} max={1} />
            <dd className={styles.state}>누락 {show(snapshot.reconcile.missing)} · 중복 {show(snapshot.reconcile.duplicate)} · 예상 밖 {show(snapshot.reconcile.unexpected)}</dd>
          </div>
          <div className={styles.kpi}>
            <dt title="Kafka 소비 그룹 lag — 받았지만 아직 처리하지 못한 메시지 수">Kafka에 쌓인 메시지</dt>
            <dd className={styles.value}>{show(lag)}{lag !== null && <small>개</small>}</dd>
            <Sparkline values={snapshot.transactionLag} max={Math.max(70, ...known(snapshot.transactionLag))} />
            <dd className={styles.state}>transactions {show(lag)} · alerts {show(snapshot.alertLag)}</dd>
          </div>
          <div className={styles.kpi}>
            <dt title="최근 5분 동안 저장한 의견 중 95%가 이 시간 안에 끝났어요(p95)">의견 저장 시간</dt>
            <dd className={styles.value}>{p95 === null ? '—' : (p95 * 1000).toFixed(0)}{p95 !== null && <small>ms</small>}</dd>
            <Sparkline values={snapshot.reviewP95} max={Math.max(REVIEW_TARGET_SECONDS, ...known(snapshot.reviewP95))} warning={p95 !== null && p95 > REVIEW_TARGET_SECONDS} />
            <dd className={styles.state}>저장 95%가 이 안에 끝남 · 목표 {REVIEW_TARGET_SECONDS * 1000}ms 이하</dd>
          </div>
        </dl>
        <PipelineBand
          dayLabel={live.day ? live.day.day : fromProm ? '—' : DAYS[0].label}
          metrics={snapshot}
          savedOpinions={live.day ? live.day.savedOpinions : fromProm ? null : savedOpinions}
          source={fromProm ? (live.day ? 'Prometheus · BE' : 'Prometheus') : '시연 데이터'}
        />
        <div className={styles.lower}>
          <AlertResponse alerts={snapshot.alerts} />
        <div className={styles.charts}>
          <Glass title="초당 거래 수" detail={tps === null ? '—' : Math.round(tps).toLocaleString() + '건/초'} source="Prometheus 지표" sourceName="whiteeye_txn_published_total">
            <div className={styles.throughput} role="img" aria-label={'최근 3분 초당 거래 수, 최신 ' + (tps === null ? '값 없음' : tps + '건')}>
              <div className={styles.axis}><span>{tpsAxisMax.toLocaleString()}</span><span>{(tpsAxisMax / 2).toLocaleString()}</span><span>0</span></div>
              <div className={styles.plot}><Sparkline values={snapshot.throughput} max={tpsAxisMax} /></div>
              <div className={styles.legend}><span>3분 전</span><span>지금</span></div>
            </div>
          </Glass>
          <Glass title="처리 지연 분포" detail={'목표 ' + FRESHNESS_TARGET_SECONDS + '초 이내'} source="Prometheus 지표" sourceName="whiteeye_watermark_lag_hist_seconds">
            <ol className={styles.histogram} aria-label="처리 지연 구간별 처리 횟수">
              {snapshot.delayBuckets.map((bucket) => (
                <li key={bucket.label} className={styles.bucket} title={bucket.count + '번'} data-over={bucket.overTarget}>
                  <div className={styles.barSlot}>
                    <span className={styles.bar} style={{ height: bucket.count / limit * 100 + '%' }} />
                  </div>
                  <span className={styles.bin}><span aria-hidden="true">{bucket.label.replace(/^≤/, '')}</span><span className={styles.srOnly}>{bucket.label}초 구간 {bucket.count}번</span></span>
                </li>
              ))}
            </ol>
            <p className={styles.binNote}>막대 하나 = 그 초 안에 끝난 처리 횟수 · &gt;60은 60초 넘게 걸린 처리</p>
          </Glass>
        </div>
          <div className={styles.side}>
            <CloseChecks rows={snapshot.closeChecks} currentDay={live.day?.day ?? (fromProm ? null : snapshot.closeChecks?.at(-1)?.day ?? null)} />
            <LastIncident />
          </div>
        </div>
      </div>
    </>
  )
}
