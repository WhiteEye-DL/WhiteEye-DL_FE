import { useState } from 'react'
import type { ReactNode } from 'react'
import { Glass } from '../../ui/Glass'
import type { OpsSnapshot } from './opsSource'
import { LAST_INCIDENT, POSTMORTEM_URL, RUNBOOK_ENTRIES, SEVERITY_TEXT, TEAM_TEXT } from './runbook'
import styles from './IncidentResponse.module.css'

/** `명령` 표기를 code 로 바꿔 보여 준다 */
function withCode(text: string): ReactNode[] {
  return text.split('`').map((part, index) => (index % 2 ? <code key={index}>{part}</code> : part))
}

type OpsAlert = OpsSnapshot['alerts'][number]
export type AlertGroup = { rule: string; items: OpsAlert[] }

/** 같은 규칙이 날짜별로 여러 번 울리면(예: 9/7 · 9/8 마감 미검토) 한 줄로 묶는다. 순서는 처음 나온 자리 그대로. */
export function groupAlerts(alerts: OpsAlert[]): AlertGroup[] {
  const groups: AlertGroup[] = []
  for (const alert of alerts) {
    const group = groups.find((g) => g.rule === alert.rule)
    if (group) group.items.push(alert)
    else groups.push({ rule: alert.rule, items: [alert] })
  }
  return groups
}

const stateText = (alert: OpsAlert) => (alert.active ? '진행 중' : alert.pending ? '대기' : '해결됨')

/** 경보 목록 — 누르면 runbook 대응 절차가 펼쳐진다. 진행 중 경보는 처음부터 펼쳐 둔다. */
export function AlertResponse({ alerts }: { alerts: OpsSnapshot['alerts'] }) {
  const groups = groupAlerts(alerts)
  const [open, setOpen] = useState<string | null>(() => alerts.find((alert) => alert.active)?.rule ?? null)
  const quiet = Object.entries(RUNBOOK_ENTRIES).filter(([rule]) => !groups.some((g) => g.rule === rule))
  return (
    <Glass title="경보와 대응" detail="Alertmanager · 대응 절차" source="경보 규칙 · 대응 절차 문서" sourceName="alerts.yml · runbook.md">
      <ul className={styles.alerts}>
        {alerts.length === 0 && <li className={styles.alert}><p className={styles.empty}>지금 울리는 경보가 없어요.</p></li>}
        {groups.map(({ rule, items }) => {
          const entry = RUNBOOK_ENTRIES[rule]
          const expanded = open === rule
          const panelId = 'runbook-' + rule
          const many = items.length > 1
          const head = items.find((a) => a.active) ?? items[0]
          const active = items.some((a) => a.active)
          const mixed = new Set(items.map(stateText)).size > 1
          return (
            <li key={rule} className={styles.alert} data-active={active} data-open={expanded}>
              <button type="button" className={styles.row} aria-expanded={expanded} aria-controls={panelId}
                onClick={() => setOpen(expanded ? null : rule)} title={'경보 규칙 ' + rule}>
                <time>{head.time}</time>
                <span className={styles.what}>
                  <strong>{many ? (entry?.name ?? head.title) : head.title}{many && <em className={styles.count}>{items.length}건</em>}</strong>
                  {!many && head.detail && <small>{head.detail}</small>}
                </span>
                <span className={styles.tags}>
                  {entry && <span className={styles.tag} data-severity={entry.severity}>{SEVERITY_TEXT[entry.severity]} · {TEAM_TEXT[entry.team]}</span>}
                  <span className={styles.badge} data-active={active}>{stateText(many ? (items.find((a) => a.active) ?? head) : head)}</span>
                </span>
                <span className={styles.chevron} aria-hidden="true" />
              </button>
              {many && (
                <ul className={styles.instances} aria-label={(entry?.name ?? head.title) + ' 날짜별'}>
                  {items.map((a) => (
                    <li key={a.time + a.title} data-active={a.active}>
                      <span>{a.title}</span>
                      {mixed && <span className={styles.instanceState}>{stateText(a)}</span>}
                    </li>
                  ))}
                </ul>
              )}
              {expanded && entry && (
                <div id={panelId} className={styles.runbook}>
                  <p>{entry.meaning}</p>
                  <dl>
                    <div><dt>먼저 볼 것</dt><dd>{entry.look}</dd></div>
                    {entry.causes && (
                      <div><dt>흔한 원인</dt><dd><ul>{entry.causes.map((cause) => <li key={cause}>{cause}</li>)}</ul></dd></div>
                    )}
                    <div><dt>조치</dt><dd>{entry.steps.length === 1 ? <p>{withCode(entry.steps[0])}</p> : <ol>{entry.steps.map((step) => <li key={step}>{withCode(step)}</li>)}</ol>}</dd></div>
                    {entry.rollback && <div><dt>되돌리기</dt><dd>{withCode(entry.rollback)}</dd></div>}
                  </dl>
                  {entry.url && <a href={entry.url} target="_blank" rel="noreferrer">대응 절차 전체 보기 ↗</a>}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {quiet.length > 0 && (
        <p className={styles.quiet}><span>울리지 않는 규칙 {quiet.length}개</span> {quiet.map(([, e]) => e.name).join(' · ')}</p>
      )}
    </Glass>
  )
}

/** 최근 장애 기록 — scorer 중단 · 복구 실험 회고 요약 */
export function LastIncident() {
  return (
    <Glass title="최근 장애 기록" detail={LAST_INCIDENT.date} source="장애 회고 문서" sourceName="postmortem_scorer.md">
      <div className={styles.incident}>
        <p className={styles.incidentTitle}><strong>{LAST_INCIDENT.title}</strong><br /><small>{LAST_INCIDENT.condition}</small></p>
        <ol className={styles.timeline}>
          {LAST_INCIDENT.timeline.map((step) => (
            <li key={step.time}><time>{step.time}</time><span>{step.text}</span></li>
          ))}
        </ol>
        <dl className={styles.results}>
          {LAST_INCIDENT.results.map((result) => (
            <div key={result.label}><dt>{result.label}</dt><dd>{result.value}</dd></div>
          ))}
        </dl>
        <a href={POSTMORTEM_URL} target="_blank" rel="noreferrer">회고 전체 보기 ↗</a>
      </div>
    </Glass>
  )
}
