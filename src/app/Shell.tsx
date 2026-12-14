import type { ReactNode } from 'react'
import { Brand } from './Brand'
import { screenHref, screens } from './useHashRoute'
import type { Screen } from './useHashRoute'
import '../ui/dark-tokens.css'
import styles from './Shell.module.css'

/**
 * Grafana 주소. localhost 주소는 이 PC에서 화면을 열었을 때만 쓸 수 있으므로,
 * 다른 주소(배포 화면 · 휴대폰)로 열었으면 안 열리는 링크 대신 아예 보이지 않게 한다.
 */
export function usableGrafanaUrl(url: string | undefined, pageHost: string): string | undefined {
  const value = url?.trim()
  if (!value) return undefined
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/
  try {
    return local.test(new URL(value).hostname) && !local.test(pageHost) ? undefined : value
  } catch {
    return undefined
  }
}

export const grafanaUrl = usableGrafanaUrl(import.meta.env.VITE_GRAFANA_URL, window.location.hostname)

const icons = {
  flow: 'M3 12h4l3-7 4 14 3-7h4',
  today: 'M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Zm2 8 2 2 4-4',
  report: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6m-6 4h4',
  results: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14',
  compare: 'M3 5h7v14H3zM14 5h7v14h-7M14 9h7m-7 5h4',
  ops: 'M4 19V9m6 10V5m6 14v-7m6 7H2',
  compliance: 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6Z',
}

const labels: Record<Screen, string> = {
  flow: '거래 흐름',
  today: '오늘 검토',
  report: '검토·보고',
  results: '연구 결과',
  compare: '사례 비교',
  ops: '운영 상태',
}

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icons[name]} /></svg>
}

export function Shell({ screen, reviewDay, children }: { screen: Screen; reviewDay: string; children: ReactNode }) {
  function screenLink(target: Screen) {
    return (
      <a className={styles.link} key={target} href={screenHref(target, null, target === 'today' ? reviewDay : undefined)}
        aria-current={screen === target ? 'page' : undefined}>
        <Icon name={target} /><span>{labels[target]}</span>
      </a>
    )
  }

  return (
    <div className={'whiteeye-dark ' + styles.shell}>
      <div className={styles.grid} aria-hidden="true" />
      <div className={styles.scan} aria-hidden="true" />
      <img className={styles.crow} src={import.meta.env.BASE_URL + 'whiteeye-brand-logo.svg'} alt="" aria-hidden="true" />
      <aside className={styles.sidebar}>
        <nav id="workspace-nav" aria-label="업무 메뉴" className={styles.nav}>
          {screens.map(screenLink)}
          {grafanaUrl && (
            <a className={styles.link} href={grafanaUrl} target="_blank" rel="noreferrer">
              <Icon name="compliance" /><span>준법감시 ↗</span>
            </a>
          )}
        </nav>
      </aside>
      <main className={styles.main} aria-label={labels[screen]}>
        {screen === 'ops' || screen === 'flow' ? children : (
          <>
            <header className={styles.header}>
              <Brand />
              <h1>{labels[screen]}</h1>
              <span className={styles.mode}>과거 거래 재생 시연</span>
            </header>
            <div className={styles.workspace} key={screen}>{children}</div>
          </>
        )}
      </main>
    </div>
  )
}
