import type { PointerEvent, ReactNode } from 'react'
import { EyeMark, WhiteEyeBackground } from '../ui/WhiteEye'
import { screenHref } from './useHashRoute'
import type { Screen } from './useHashRoute'
import '../ui/dark-tokens.css'
import styles from './Shell.module.css'

export const grafanaUrl = import.meta.env.VITE_GRAFANA_URL?.trim()

const icons = {
  flow: 'M3 12h4l3-7 4 14 3-7h4',
  today: 'M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Zm2 8 2 2 4-4',
  report: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6m-6 4h4',
  ops: 'M4 19V9m6 10V5m6 14v-7m6 7H2',
  compliance: 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6Z',
  history: 'M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0ZM12 7.5V12l3 2',
  owner: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0',
}

const labels: Record<Screen, string> = {
  flow: '거래 흐름',
  today: '오늘 검토',
  report: '심사·보고',
  ops: '운영 상태',
}

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icons[name]} /></svg>
}

function updatePointer(event: PointerEvent<HTMLDivElement>) {
  if (event.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const bounds = event.currentTarget.getBoundingClientRect()
  event.currentTarget.style.setProperty('--pointer-x', String((event.clientX - bounds.left) * 2 / bounds.width - 1))
  event.currentTarget.style.setProperty('--pointer-y', String((event.clientY - bounds.top) * 2 / bounds.height - 1))
}

export function Shell({ screen, children }: { screen: Screen; children: ReactNode }) {
  function screenLink(target: Screen) {
    return (
      <a className={styles.link} key={target} href={screenHref(target)} aria-current={screen === target ? 'page' : undefined}>
        <Icon name={target} />{labels[target]}
      </a>
    )
  }

  return (
    <div className={'whiteeye-dark ' + styles.shell} onPointerMove={updatePointer} onPointerLeave={(event) => {
      event.currentTarget.style.removeProperty('--pointer-x')
      event.currentTarget.style.removeProperty('--pointer-y')
    }}>
      {/* 오래 읽고 쓰는 화면에서는 배경 눈을 눌러 글씨가 먼저 보이게 한다 */}
      <WhiteEyeBackground dim={screen === 'today' || screen === 'report'} />
      <aside className={styles.sidebar}>
        <a className={styles.brand} href={screenHref('flow')}><EyeMark />WhiteEye</a>
        <nav aria-label="메뉴" className={styles.nav}>
          <div className={styles.group} role="group" aria-label="업무">
            <span className={styles.groupLabel} aria-hidden="true">업무</span>
            {(['flow', 'today', 'report'] as const).map(screenLink)}
          </div>
          <div className={styles.group} role="group" aria-label="시스템">
            <span className={styles.groupLabel} aria-hidden="true">시스템</span>
            {screenLink('ops')}
            {grafanaUrl ? (
              <a className={styles.link} href={grafanaUrl} target="_blank" rel="noreferrer">
                <Icon name="compliance" />준법감시<span className={styles.note} aria-label="새 탭">↗</span>
              </a>
            ) : (
              <span className={styles.link} aria-disabled="true"><Icon name="compliance" />준법감시<span className={styles.note}>미설정</span></span>
            )}
            <span className={styles.link} aria-disabled="true"><Icon name="history" />지난 기록<span className={styles.note}>준비 중</span></span>
            <span className={styles.link} aria-disabled="true"><Icon name="owner" />보고책임자<span className={styles.note}>준비 중</span></span>
          </div>
        </nav>
        <p className={styles.role}>담당자로 보는 중</p>
      </aside>
      <main className={styles.main} aria-label={labels[screen]}>
        {screen === 'ops' || screen === 'flow' ? children : (
          <>
            <header className={styles.header}>
              <h1>{labels[screen]}</h1>
              <span>과거 거래 재생 시연</span>
            </header>
            <div className={styles.workspace} key={screen}>{children}</div>
          </>
        )}
      </main>
    </div>
  )
}
