import { useState } from 'react'
import { Shell } from './app/Shell'
import { screenHref, useHashRoute } from './app/useHashRoute'
import { ComparePage } from './features/compare/ComparePage'
import { OpsPage } from './features/ops/OpsPage'
import { FlowPage } from './features/flow/FlowPage'
import { useFlowReplay } from './features/flow/useFlowReplay'
import { useLiveReplay, type FlowControls } from './features/flow/useLiveReplay'
import { useFeed } from './features/live/dayFeed'
import { ResultsPage } from './features/results/ResultsPage'
import { ReportPage } from './features/report/ReportPage'
import ReviewDesk from './views/ReviewDesk'

export default function App() {
  const { screen, caseId, day, entryId } = useHashRoute()
  const sampleReplay = useFlowReplay()
  // BE가 있으면 BE 재생(/replay · /ws/replay)을, 없으면 화면 안 시연 재생을 쓴다
  const liveReplay = useLiveReplay()
  const flowReplay: FlowControls = liveReplay.controls ?? { ...sampleReplay, source: 'sample' }
  const { days } = useFeed()
  const [lastDay, setLastDay] = useState(days[0].key)
  const requestedDay = days.find((item) => item.key === day)
  const focusId = screen === 'today' ? entryId ?? caseId : caseId
  const caseDay = focusId && days.find((item) =>
    item.cases.some((entry) => entry.id === focusId || entry.case_id === focusId) ||
    item.outOfListRules.some((entry) => entry.id === focusId),
  )
  const dayKey = requestedDay?.key || (caseDay && caseDay.key) || lastDay

  function openReview(nextDay: string, nextEntryId: string | null) {
    setLastDay(nextDay)
    const sampleCase = days.find((item) => item.key === nextDay)?.cases.find((entry) => entry.id === nextEntryId)
    window.location.hash = screenHref('today', sampleCase?.case_id ?? nextEntryId, nextDay, sampleCase?.id)
  }

  function openReportReview(nextCaseId: string) {
    window.location.hash = screenHref('report', nextCaseId)
  }

  return (
    <Shell screen={screen} reviewDay={flowReplay.day.key}>
      {screen === 'flow' && <FlowPage onOpenReview={openReview} controls={flowReplay} />}
      {screen === 'today' && (
        <ReviewDesk key={dayKey} dayKey={dayKey} focusCase={focusId} onOpenReportReview={openReportReview} />
      )}
      {screen === 'report' && <ReportPage key={caseId} focusCaseId={caseId} onBackToDesk={openReview} />}
      {screen === 'results' && <ResultsPage />}
      {screen === 'compare' && <ComparePage />}
      {screen === 'ops' && <OpsPage />}
    </Shell>
  )
}