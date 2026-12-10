import { useState } from 'react'
import { Shell } from './app/Shell'
import { screenHref, useHashRoute } from './app/useHashRoute'
import { DAYS } from './data/sample'
import { OpsPage } from './features/ops/OpsPage'
import { FlowPage } from './features/flow/FlowPage'
import ReportReview from './views/ReportReview'
import ReviewDesk from './views/ReviewDesk'

export default function App() {
  const { screen, caseId, day } = useHashRoute()
  const [lastDay, setLastDay] = useState(DAYS[0].key)
  const requestedDay = DAYS.find((item) => item.key === day)
  const caseDay = caseId && DAYS.find((item) => item.cases.some((entry) => entry.case_id === caseId))
  const dayKey = requestedDay?.key || (caseDay && caseDay.key) || lastDay

  function openReview(nextDay: string, nextCaseId: string | null) {
    setLastDay(nextDay)
    const sampleCase = DAYS.find((item) => item.key === nextDay)?.cases.find((entry) => entry.id === nextCaseId)
    window.location.hash = screenHref('today', sampleCase?.case_id ?? nextCaseId, nextDay)
  }

  function openReportReview(nextCaseId: string) {
    window.location.hash = screenHref('report', nextCaseId)
  }

  return (
    <Shell screen={screen}>
      {screen === 'flow' && <FlowPage onOpenReview={openReview} />}
      {screen === 'today' && (
        <ReviewDesk key={dayKey} dayKey={dayKey} focusCase={caseId} onOpenReportReview={openReportReview} />
      )}
      {screen === 'report' && <ReportReview key={caseId} focusCaseId={caseId} onBackToDesk={openReview} />}
      {screen === 'ops' && <OpsPage />}
    </Shell>
  )
}
