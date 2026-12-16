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

/** 경보 목록 — 누르면 runbook 대응 절차가 펼쳐진다. 진행 중 경보는 처음부터 펼쳐 둔다. */
export function AlertResponse({ alerts }: { alerts: OpsSnapshot['alerts'] }) {
  const [open, setOpen] = useState<string | null>(() => alerts.find((alert) => alert.active)?.rule ?? null)
  return (
    <Glass title="경보와 대응" detail="Alertmanager · 대응 절차" source="경보 규칙 · 대응 절차 문서" sourceName="alerts.yml · runbook.md">
      <ul className={styles.alerts}>
        {alerts.length === 0 && <li className={styles.alert}><p className={styles.empty}>지금 울리는 경보가 없어요.</p></li>}
        {alerts.map((alert) => {
          const entry = RUNBOOK_ENTRIES[alert.rule]
          const expanded = open === alert.rule
          const panelId = 'runbook-' + alert.rule
          return (
            <li key={alert.rule + alert.time + alert.title} className={styles.alert} data-active={alert.active} data-open={expanded}>
              <button type="button" className={styles.row} aria-expanded={expanded} aria-controls={panelId}
                onClick={() => setOpen(expanded ? null : alert.rule)} title={'경보 규칙 ' + alert.rule}>
                <time>{alert.time}</time>
                <span className={styles.what}>
                  <strong>{alert.title}</strong>
                  {alert.detail && <small>{alert.detail}</small>}
                </span>
                <span className={styles.tags}>
                  {entry && <span className={styles.tag} data-severity={entry.severity}>{SEVERITY_TEXT[entry.severity]} · {TEAM_TEXT[entry.team]}</span>}
                  <span className={styles.badge} data-active={alert.active}>{alert.active ? '진행 중' : alert.pending ? '대기' : '해결됨'}</span>
                </span>
                <span className={styles.chevron} aria-hidden="true" />
              </button>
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
