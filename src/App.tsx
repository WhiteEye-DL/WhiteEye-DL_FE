import { useCallback, useEffect, useState } from 'react'
import { presenterKey } from './app/identity'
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
  // 공개 체험 서버에서 발표자 키 없이 재생을 누르면(403) 서버 재생은 그대로 두고 이 브라우저에서만 시연 데이터로 돈다
  const [visitorPlay, setVisitorPlay] = useState(false)
  const { refused, clearRefused } = liveReplay
  const { setPlaying: playSample, restart: restartSample } = sampleReplay
  useEffect(() => {
    if (!refused || presenterKey()) return
    setVisitorPlay(true)
    playSample(true)
  }, [refused, playSample])
  const backToServer = useCallback(() => {
    restartSample(9 * 60)
    setVisitorPlay(false)
    clearRefused()
  }, [restartSample, clearRefused])
  const serverDay = liveReplay.controls?.day.key
  const flowReplay: FlowControls = visitorPlay
    ? { ...sampleReplay, source: 'sample', visitor: true, reviewDay: serverDay, backToServer }
    : liveReplay.controls ?? { ...sampleReplay, source: 'sample' }
  const { days } = useFeed()
  const [lastDay, setLastDay] = useState(days[0].key)
  const requestedDay = days.find((item) => item.key === day)
  const focusId = screen === 'today' ? entryId ?? caseId : caseId
  const caseDay = focusId && days.find((item) =>
    item.cases.some((entry) => entry.id === focusId || entry.case_id === focusId) ||
    item.outOfListRules.some((entry) => entry.id === focusId),
  )
  // 주소의 날짜가 목록에서 빠져도(다음 날 마감) 다른 날로 바꿔 화면을 새로 만들지 않는다. 오늘 검토가 선택을 비우고 알린다
  const dayKey = requestedDay?.key || day || (caseDay && caseDay.key) || lastDay

  function openReview(nextDay: string, nextEntryId: string | null) {
    setLastDay(nextDay)
    const sampleCase = days.find((item) => item.key === nextDay)?.cases.find((entry) => entry.id === nextEntryId)
    window.location.hash = screenHref('today', sampleCase?.case_id ?? nextEntryId, nextDay, sampleCase?.id)
  }

  function openReportReview(nextCaseId: string) {
    window.location.hash = screenHref('report', nextCaseId)
  }

  return (
    <Shell screen={screen} reviewDay={flowReplay.reviewDay ?? flowReplay.day.key}>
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