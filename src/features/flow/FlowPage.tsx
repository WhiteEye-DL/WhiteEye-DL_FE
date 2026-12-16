import { useEffect, useMemo, useRef, useState } from 'react'
import { Brand } from '../../app/Brand'
import HourChart from '../../components/HourChart'
import { CRITERIA, DAYS, SPEEDS, hhmm, money, processedUntil, usd } from '../../data/sample'
import { useReviewLog } from '../../store/reviews'
import { Glass } from '../../ui/Glass'
import { FlowOverview } from './FlowOverview'
import { AnomalyAlert } from './AnomalyAlert'
import { AlertToasts } from './AlertToasts'
import { AlertInbox, type InboxAlert } from './AlertInbox'
import { TransactionPreview } from './TransactionPreview'
import { useAlertModalSetting } from './useAlertModalSetting'
import { toReplayRow, toReviewView } from './replayRows'
import type { FlowControls } from './useLiveReplay'
import { useViewBank } from '../live/dayFeed'
import { ruleScopeNote, shortAccounts } from '../../ui/plainText'
import styles from './FlowPage.module.css'

export function FlowPage({ onOpenReview, controls }: {
  onOpenReview: (day: string, entryId: string | null) => void
  controls: FlowControls
}) {
  const { day, minute, speed, closed, running, alerts, acknowledgeAlert, loadDay, restart, setSpeed, setPlaying } = controls
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [missedId, setMissedId] = useState<string | null>(null)
  const [alertModalOn, toggleAlertModal] = useAlertModalSetting()
  const [inboxOpen, setInboxOpen] = useState(false)
  const inboxOpener = useRef<HTMLElement | null>(null)
  const inboxButton = useRef<HTMLButtonElement>(null)
  const [alarmSeen, setAlarmSeen] = useState<ReadonlySet<string>>(() => new Set())
  const reviews = useReviewLog()
  const viewBank = useViewBank(controls.source === 'api' ? day.cases[0]?.tx_id ?? null : null)
  // BE 재생 중 마감 전에는 오늘 검토가 아직 확정 목록이 아니다(/queue 409) → 검토로 보내지 않는다
  // 청중 체험 재생은 시연 데이터라 그 거래는 서버 오늘 검토 목록에 없다 → 경보에서 검토로 보내지 않는다
  const visitor = controls.visitor === true
  const reviewLocked = visitor || (controls.source === 'api' && !closed)
  const lockedNote = visitor ? '체험 재생 거래는 예시라 오늘 검토 목록에 없어요 — 오늘 검토에서 서버 목록을 열어 보세요' : '마감 뒤 오늘 검토에서 검토할 수 있어요'
  function openReview(entryId: string | null) {
    if (!reviewLocked) onOpenReview(day.key, entryId)
  }

  const caseEvents = useMemo(() => day.cases.map((entry) => ({
    id: entry.id,
    minute: entry.candidate.minute,
    amount: entry.candidate.usd,
    from: entry.candidate.from,
    to: entry.candidate.to,
    text: entry.criteria.map((id) => CRITERIA[id]).join(' · '),
    ruleIds: entry.rule_hits.map(({ rule_id }) => rule_id).join(', '),
  })), [day])
  const outsideEvents = useMemo(() => day.outOfListRules.map((entry) => ({
    id: entry.id,
    minute: entry.minute,
    amount: entry.txn.usd,
    from: entry.txn.from,
    to: entry.txn.to,
    text: entry.rule_hits.map(({ reason_text }) => reason_text).join(' · '),
    ruleIds: entry.rule_hits.map(({ rule_id }) => rule_id).join(', '),
  })), [day])
  const recent = [...caseEvents, ...outsideEvents]
    .filter((entry) => entry.minute <= minute).sort((a, b) => b.minute - a.minute).slice(0, 24)
  // 좁은 표에서는 계좌 끝자리만 보인다(전체 번호는 title · aria-label). 다른 줄과도 헷갈리지 않게 표 전체 계좌로 줄인다
  const shortNames = shortAccounts([...new Set(recent.flatMap((entry) => [entry.from, entry.to]))])
  const scopeNote = ruleScopeNote(viewBank)

  const { reviewed } = useMemo(() => {
    const reviewed = new Set<string>()
    const cases = new Map(day.cases.map((entry) => [entry.case_id, toReplayRow(entry, day.key)]))
    for (const [caseId, history] of Object.entries(reviews)) {
      const row = cases.get(caseId)
      if (!row) continue
      if (history.some((review) => toReviewView(review, row) !== null)) reviewed.add(caseId)
    }
    return { reviewed }
  }, [day, reviews])

  const seconds = Math.min(59, Math.floor((minute - Math.floor(minute)) * 60))
  const clock = hhmm(minute) + ':' + String(seconds).padStart(2, '0')
  const replay = {
    day: day.key, dayLabel: day.label, minute, speed, playing: running,
    processed: controls.processed ?? processedUntil(minute), cases: day.cases, outOfListRules: day.outOfListRules,
  }
  const alertIds = useMemo(() => new Set(alerts.map((alert) => alert.id)), [alerts])

  // 경보함: 이번 재생에서 들어온 경보 전체(재생 훅이 들고 있어 화면을 옮겨도 남는다). 확인한 것은 alerts에서만 빠진다
  const log = controls.alertLog ?? alerts
  const inbox = useMemo<InboxAlert[]>(() => {
    const rules = new Map(day.cases.map((entry) => [entry.id, entry.rule_hits.map(({ rule_id }) => rule_id).join(', ')]))
    return log.map((alert) => ({ ...alert, ruleIds: rules.get(alert.id) ?? '', acknowledged: !alertIds.has(alert.id) }))
  }, [log, day, alertIds])
  // 재생 중 잠정 목록(상위 50건)은 계속 바뀌어, 지금 목록만 세면 지난 시간 막대가 줄어든다.
  // 이번 재생에서 한 번이라도 오른 거래를 센다. 목록 밖 규칙 경보는 최근 50건만 와서 서버 재생에서는 뺀다.
  const live = controls.source === 'api'
  const hourly = useMemo(() => {
    const listed = new Map(day.cases.map((entry) => [entry.id, { minute: entry.candidate.minute, ai: entry.rule_hits.length === 0 }]))
    if (live && !closed) log.forEach((alert) => { if (!listed.has(alert.id)) listed.set(alert.id, { minute: alert.minute, ai: alert.aiOnly }) })
    const all = [...listed.values()]
    return {
      rule: [...all.filter((entry) => !entry.ai), ...(live ? [] : outsideEvents)].map((entry) => entry.minute),
      ai: all.filter((entry) => entry.ai).map((entry) => entry.minute),
    }
  }, [day, log, live, closed, outsideEvents])
  const visibleCases = day.cases.filter((entry) => entry.candidate.minute <= minute)
  const kpis = {
    queue: visibleCases.length,
    aiOnly: visibleCases.filter((entry) => entry.rule_hits.length === 0).length,
    waiting: visibleCases.filter((entry) => !reviewed.has(entry.case_id)).length,
  }
  const preview = day.cases.find((entry) => entry.id === previewId && entry.candidate.minute <= minute)

  // 기본은 재생을 멈추지 않는 알림 칸(AlertToasts). 「멈춤 경고」를 켜면 AI만 찾은 거래에서 가운데 창을 띄우고 멈춘다
  const unseenAi = alerts.filter((alert) => alert.aiOnly && !alarmSeen.has(alert.id))
  const alarm = alertModalOn && !preview && unseenAi.length
    ? day.cases.find((entry) => entry.id === unseenAi[0].id) ?? null
    : null
  const alarmId = alarm?.id ?? null
  // 같은 경보에는 일시정지를 한 번만 보낸다(실패해도 다시 보내며 반복하지 않게)
  const pausedFor = useRef<string | null>(null)
  useEffect(() => {
    if (!alarmId || pausedFor.current === alarmId) return
    pausedFor.current = alarmId
    setPlaying(false)
  }, [alarmId, setPlaying])
  function markSeen(ids: string[]) {
    setAlarmSeen((previous) => new Set([...previous, ...ids]))
  }
  function resetAlarms() {
    setAlarmSeen(new Set())
    pausedFor.current = null
  }

  // 경보함 — 입구는 머리줄 「경보함 N」 · 「최근 경보」 전체 보기 · 알림 칸 머리 세 곳
  function openInbox(opener: HTMLElement) {
    inboxOpener.current = opener
    setInboxOpen(true)
  }
  function closeInbox() {
    setInboxOpen(false)
    // 닫으면 포커스를 경보함을 연 버튼으로 돌려준다
    // (알림 칸은 시간이 지나 사라졌을 수 있으니 그때는 머리줄 버튼으로)
    window.setTimeout(() => (inboxOpener.current?.isConnected ? inboxOpener.current : inboxButton.current)?.focus(), 0)
  }
  const unacknowledged = inbox.filter((alert) => !alert.acknowledged).length

  function restartFromZero() {
    setMissedId(null)
    resetAlarms()
    restart(0)
  }

  const isListed = (id: string) => day.cases.some((entry) => entry.id === id && entry.candidate.minute <= minute)
  /** 거래를 열었으면 true. 마감 전인데 잠정 목록에 없으면 열 곳이 없으니 안내만 띄우고 false */
  function pick(id: string) {
    if (isListed(id)) {
      setMissedId(null)
      setPreviewId(id)
      return true
    }
    if (reviewLocked) {
      setMissedId(id)
      return false
    }
    openReview(id)
    return true
  }
  // 그 거래가 다시 목록에 들어오거나 마감되면 안내를 거둔다
  const missedNote = missedId && reviewLocked && !isListed(missedId)
    ? '이 거래는 지금은 잠정 상위 50건 밖이에요. 마감 뒤 확인해 주세요' : undefined
  const toastsShown = !alarm && !inboxOpen && alerts.length > 0

  return (
    <>
      <header className={styles.topbar}>
        <div className={styles.heading}>
          <Brand />
          <h1 className={styles.srOnly}>거래 흐름</h1>
          <dl className={styles.kpis}>
            <div>
              <dt>재생 중인 날</dt>
              <dd>
                <select aria-label="재생할 날" value={day.key} onChange={(event) => {
                  setPreviewId(null)
                  setMissedId(null)
                  resetAlarms()
                  loadDay(event.target.value)
                }}>
                  {(controls.days?.length ? controls.days : DAYS.map((entry) => entry.key))
                    .map((key) => <option key={key} value={key}>{key}</option>)}
                </select>
              </dd>
            </div>
            <div><dt>{closed ? '오늘 검토 목록' : '잠정 검토 목록'}</dt><dd>{kpis.queue.toLocaleString('ko-KR')}건</dd></div>
            <div><dt title={['모델 목록 중 모의 규칙 미적중 — 정답을 찾은 건수가 아니에요.', scopeNote].filter(Boolean).join(' ')}>모의 규칙 미적중</dt><dd data-tone="risk">{kpis.aiOnly.toLocaleString('ko-KR')}건</dd></div>
            <div><dt>남은 검토</dt><dd>{kpis.waiting.toLocaleString('ko-KR')}건</dd></div>
          </dl>
        </div>
        <div className={styles.actions}>
          <button ref={inboxButton} type="button" className={styles.inboxButton} aria-haspopup="dialog" aria-expanded={inboxOpen}
            aria-label={`경보함 · 확인 안 한 경보 ${unacknowledged}건`} onClick={(event) => openInbox(event.currentTarget)}>
            <span className={styles.inboxIcon} aria-hidden="true" />
            경보함
            <b key={unacknowledged} data-empty={unacknowledged === 0}>{unacknowledged.toLocaleString('ko-KR')}</b>
          </button>
          <time className={styles.clock} aria-label={'재생 시각 ' + clock}>{clock}</time>
          <span className={styles.status} data-playing={running}>{closed ? '재생 완료' : running ? '재생 중' : '일시정지'}</span>
          {closed ? (
            <button className={styles.play} onClick={restartFromZero}>처음부터 다시</button>
          ) : (
            <button className={styles.play} onClick={() => setPlaying((value) => !value)}>
              {running ? '일시정지' : '재생'}
            </button>
          )}
        </div>
      </header>
      <div className={styles.content}>
        <div className={styles.toolbar}>
          <span className={styles.queueNote}>
            {visitor && <b className={styles.visitorNote}>내 화면에서만 도는 체험 재생 · 발표 화면과 다른 사람 화면은 그대로예요 · </b>}
            과거 거래 재생 시연 · {controls.source === 'api' ? '서버 재생' : '시연 데이터'} ·{' '}
            {closed ? '위험 점수 상위 ' + day.k + '건 확정' : controls.source === 'api' ? '잠정 목록(점수 상위 50건) · 목록 밖 규칙 경보는 최근 50건 기준 · 24시 마감' : '잠정 목록 · 24시 마감'}
            {controls.note && <b role="status"> · {controls.note}</b>}
            {missedNote && !toastsShown && <b role="status"> · {missedNote}</b>}
          </span>
          <div className={styles.tools}>
            <div className={styles.speeds} role="radiogroup" aria-label="재생 속도">
              {SPEEDS.map((entry) => (
                <button key={entry.value} type="button" role="radio" aria-checked={speed === entry.value} onClick={() => setSpeed(entry.value)}>
                  {entry.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={restartFromZero}>처음부터</button>
            <button type="button" aria-pressed={alertModalOn} onClick={toggleAlertModal}
              aria-describedby="alert-modal-help">
              멈춤 경고 {alertModalOn ? '켬' : '끔'}
            </button>
            <span id="alert-modal-help" className={styles.srOnly}>기본은 재생을 멈추지 않고 왼쪽 아래 알림 칸에 경보를 쌓아요. 켜 두면 모의 규칙에 안 걸린 검토 대상이 들어올 때 화면 가운데에 경고 창을 띄우고 재생을 멈춰요</span>
            {visitor && controls.backToServer && <button type="button" onClick={controls.backToServer}>발표 화면 보기</button>}
            {closed && <button className={styles.play} onClick={() => onOpenReview(controls.reviewDay ?? day.key, null)}>오늘 검토 시작</button>}
          </div>
        </div>
        <FlowOverview replay={replay} reviewed={reviewed} alertIds={alertIds}
          onOpenCase={pick}
          chart={<HourChart aiLabel="모의 규칙 미적중" title={live ? '시간대별 검토 목록에 오른 거래' : undefined}
            ruleMinutes={hourly.rule} aiMinutes={hourly.ai} now={minute} />}
          feed={(
            <Glass title="최근 경보" detail="최근 24건 · 목록 밖 규칙 경보 포함"
              actions={<button type="button" className={styles.feedMore} aria-haspopup="dialog"
                onClick={(event) => openInbox(event.currentTarget)}>전체 보기 → 경보함</button>}>
              {recent.length > 0 ? (
                <div className={styles.feedTable}>
                  <table className={styles.recent} aria-label="최근 경보">
                    <thead><tr><th scope="col">시각</th><th scope="col">거래 내역</th><th scope="col">금액(달러)</th></tr></thead>
                    <tbody>
                      {recent.map((entry) => (
                        <tr key={entry.id}>
                          <td>{hhmm(entry.minute)}</td>
                          <td className={styles.detailCell}>
                            <button type="button" className={styles.caseLink} title={`${entry.from} → ${entry.to}`} aria-label={`${entry.from} → ${entry.to}`} onClick={() => pick(entry.id)}>
                              {shortNames.get(entry.from)} → {shortNames.get(entry.to)}
                            </button>
                            {(entry.ruleIds || entry.text) && <small className={styles.feedRules}>{[entry.ruleIds, entry.text].filter(Boolean).join(' · ')}</small>}
                          </td>
                          <td title={usd(entry.amount)}>{money(entry.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className={styles.empty}>아직 들어온 경보가 없습니다.</p>}
            </Glass>
          )} />
      </div>
      {!alarm && (
        <AlertToasts alerts={alerts} inbox={inbox} closed={closed} inboxOpen={inboxOpen} onOpenInbox={openInbox} reviewLockedNote={reviewLocked ? lockedNote : undefined} notice={missedNote}
          onDetail={(id) => { if (pick(id)) acknowledgeAlert(id) }}
          onReview={(id) => { acknowledgeAlert(id); openReview(id) }}
          onClearAll={() => acknowledgeAlert()} />
      )}
      {inboxOpen && !alarm && (
        <AlertInbox items={inbox} closed={closed} reviewLockedNote={reviewLocked ? lockedNote : undefined} notice={missedNote}
          onClose={closeInbox} onClearAll={() => acknowledgeAlert()}
          onDetail={(id) => { if (pick(id)) acknowledgeAlert(id) }}
          onReview={(id) => { setInboxOpen(false); acknowledgeAlert(id); openReview(id) }} />
      )}
      {alarm && <AnomalyAlert entry={alarm} others={unseenAi.length - 1}
        onDetail={() => { markSeen([alarm.id]); acknowledgeAlert(alarm.id); setPreviewId(alarm.id) }}
        reviewLockedNote={reviewLocked ? lockedNote : undefined}
        onReview={() => { markSeen([alarm.id]); acknowledgeAlert(alarm.id); openReview(alarm.id) }}
        onContinue={() => { markSeen(unseenAi.map((alert) => alert.id)); setPlaying(true) }}
        onDismiss={() => markSeen([alarm.id])} />}
      {preview && <TransactionPreview entry={preview} viewBank={viewBank} onClose={() => setPreviewId(null)}
        reviewLockedNote={reviewLocked ? lockedNote : undefined}
        onOpenReview={() => { setPreviewId(null); openReview(preview.id) }} />}
    </>
  )
}
