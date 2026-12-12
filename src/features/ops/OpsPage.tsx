import { grafanaUrl } from '../../app/Shell'
import { Brand } from '../../app/Brand'
import { DAYS } from '../../data/sample'
import { useReviewLog } from '../../store/reviews'
import { Glass } from '../../ui/Glass'
import { AlertResponse, LastIncident } from './IncidentResponse'
import { PipelineBand } from './PipelineBand'
import { useLiveOps } from '../live/liveOps'
import { FRESHNESS_TARGET_SECONDS, REVIEW_TARGET_SECONDS } from './opsSource'
import styles from './OpsPage.module.css'

function Sparkline({ values: raw, max: rawMax, warning = false }: { values: number[]; max: number; warning?: boolean }) {
  // 값이 하나뿐이거나 없으면 평평한 선으로(0으로 나누기 방지)
  const values = raw.length >= 2 ? raw : [raw[0] ?? 0, raw[0] ?? 0]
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
  const p95 = snapshot.reviewP95.at(-1) ?? 0
  const lag = snapshot.transactionLag.at(-1) ?? 0
  const activeCount = snapshot.alerts.filter((alert) => alert.active).length
  const reconcileCount = Object.values(snapshot.reconcile).reduce((total, value) => total + value, 0)
  const limit = Math.max(1, ...snapshot.delayBuckets.map((bucket) => bucket.count))
  const tps = snapshot.throughput.at(-1) ?? 0
  const reviews = useReviewLog()
  const savedOpinions = Object.values(reviews).reduce((total, history) => total + history.length, 0)

  return (
    <>
      <header className={styles.topbar}>
        <Brand />
        <h1>운영 상태</h1>
        <p>{fromProm ? 'Prometheus 실제 값 · Grafana와 같은 식 · 5초마다 갱신' : '시연 데이터 · 5초마다 갱신'}</p>
        {live.note && <p className={styles.sourceNote} role="status" data-source={live.source}>{live.note}</p>}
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
            <dd className={styles.value}>{snapshot.freshnessBudget}<small>%</small></dd>
            <IrisGauge percent={snapshot.freshnessBudget} />
            <dd className={styles.state}>틱 99%가 {FRESHNESS_TARGET_SECONDS}초 이내 목표</dd>
          </div>
          <div className={styles.kpi}>
            <dt>정합성</dt>
            <dd className={styles.value}>{reconcileCount}<small>건</small></dd>
            <Sparkline values={[0, 0]} max={1} />
            <dd className={styles.state}>누락 {snapshot.reconcile.missing} · 중복 {snapshot.reconcile.duplicate} · 예상 밖 {snapshot.reconcile.unexpected}</dd>
          </div>
          <div className={styles.kpi}>
            <dt>Kafka 소비 그룹 lag</dt>
            <dd className={styles.value}>{lag}<small>개</small></dd>
            <Sparkline values={snapshot.transactionLag} max={Math.max(70, ...snapshot.transactionLag)} />
            <dd className={styles.state}>transactions {lag} · alerts {snapshot.alertLag}</dd>
          </div>
          <div className={styles.kpi}>
            <dt>의견 저장 p95</dt>
            <dd className={styles.value}>{snapshot.reviewP95.length ? (p95 * 1000).toFixed(0) : '—'}<small>ms</small></dd>
            <Sparkline values={snapshot.reviewP95} max={Math.max(REVIEW_TARGET_SECONDS, ...snapshot.reviewP95)} warning={p95 > REVIEW_TARGET_SECONDS} />
            <dd className={styles.state}>목표 {REVIEW_TARGET_SECONDS * 1000}ms 이하</dd>
          </div>
        </dl>
        <PipelineBand
          dayLabel={live.day ? live.day.day : DAYS[0].label}
          metrics={snapshot}
          savedOpinions={live.day ? live.day.savedOpinions : savedOpinions}
          source={fromProm ? (live.day ? 'Prometheus · BE' : 'Prometheus') : '시연 데이터'}
        />
        <div className={styles.lower}>
          <AlertResponse alerts={snapshot.alerts} />
        <div className={styles.charts}>
          <Glass title="초당 거래 수" detail={Math.round(tps).toLocaleString() + '건/초'} source="whiteeye_txn_published_total">
            <div className={styles.throughput} role="img" aria-label={'최근 3분 초당 거래 수, 최신 ' + tps + '건'}>
              <div className={styles.axis}><span>600</span><span>300</span><span>0</span></div>
              <div className={styles.plot}><Sparkline values={snapshot.throughput} max={600} /></div>
              <div className={styles.legend}><span>3분 전</span><span>지금</span></div>
            </div>
          </Glass>
          <Glass title="처리 지연 분포" detail={'목표 ' + FRESHNESS_TARGET_SECONDS + '초 이내'} source="whiteeye_watermark_lag_hist_seconds">
            <ol className={styles.histogram} aria-label="처리 지연 구간별 틱 수">
              {snapshot.delayBuckets.map((bucket) => (
                <li key={bucket.label} className={styles.bucket} title={bucket.count + '틱'} data-over={bucket.overTarget}>
                  <div className={styles.barSlot}>
                    <span className={styles.bar} style={{ height: bucket.count / limit * 100 + '%' }} />
                  </div>
                  <span className={styles.bin}>{bucket.label}<span className={styles.srOnly}>초 구간 {bucket.count}틱</span></span>
                </li>
              ))}
            </ol>
          </Glass>
        </div>
          <LastIncident />
        </div>
      </div>
    </>
  )
}
