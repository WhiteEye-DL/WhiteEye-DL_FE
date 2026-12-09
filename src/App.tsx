import { useState } from 'react'
import FlowScroll from './views/FlowScroll'
import ReportReview from './views/ReportReview'
import ReviewDesk from './views/ReviewDesk'
import './App.css'

type Screen = 'flow' | 'today' | 'report'

const complianceUrl = import.meta.env.VITE_GRAFANA_URL?.trim()
const MENU: { key: Screen | 'compliance' | 'log' | 'decide'; char: string; label: string; ready: boolean }[] = [
  { key: 'flow', char: '流', label: '거래 흐름', ready: true },
  { key: 'today', char: '今', label: '오늘 검토', ready: true },
  { key: 'report', char: '報', label: '심사·보고', ready: true },
  { key: 'compliance', char: '監', label: '준법감시', ready: Boolean(complianceUrl) },
  { key: 'log', char: '記', label: '지난 기록', ready: false },
  { key: 'decide', char: '決', label: '보고책임자', ready: false },
]

export default function App() {
  const [screen, setScreen] = useState<Screen>('flow')
  const [dayKey, setDayKey] = useState('2022-09-07')
  const [focusCase, setFocusCase] = useState<string | null>(null)
  const [reportCaseId, setReportCaseId] = useState<string | null>(null)

  function go(key: string) {
    if (key === 'compliance' && complianceUrl) {
      window.open(complianceUrl, '_blank', 'noopener,noreferrer')
      return
    }
    if (key === 'flow' || key === 'today' || key === 'report') {
      if (key === 'today') setFocusCase(null)
      setScreen(key)
    }
  }

  function openReview(day: string, caseId: string | null) {
    setDayKey(day)
    setFocusCase(caseId)
    setScreen('today')
  }

  function openReportReview(caseId: string) {
    setReportCaseId(caseId)
    setScreen('report')
  }

  return (
    <div className="shell">
      <nav className="rail" aria-label="메뉴">
        <img className="mark" src="/logo.svg" alt="WhiteEye" width={44} height={44} />
        {MENU.map((item) => (
          <button
            key={item.key}
            className={item.key === screen ? 'item on' : 'item'}
            disabled={!item.ready}
            title={item.ready ? item.label : `${item.label} (준비 중)`}
            onClick={() => go(item.key)}
          >
            <span className="char serif">{item.char}</span>
            <span className="label">{item.label}</span>
          </button>
        ))}
        <p className="role">담당자로 보는 중</p>
      </nav>

      <main className="page">
        <div className="turn" key={screen}>
          {screen === 'flow' && <FlowScroll onOpenReview={openReview} />}
          {screen === 'today' && (
            <ReviewDesk dayKey={dayKey} focusCase={focusCase} onOpenReportReview={openReportReview} />
          )}
          {screen === 'report' && <ReportReview focusCaseId={reportCaseId} onBackToDesk={openReview} />}
        </div>
      </main>
    </div>
  )
}
