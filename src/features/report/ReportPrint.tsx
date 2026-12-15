import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import type { ReportDraft } from '../../types'
import { authorLabel } from '../../ui/plainText'
import { REPORT_DISCLAIMER } from '../../data/reviewReports'
import { ReportSections, STATUS_LABEL } from './ReportDraftPanel'
import styles from './ReportPrint.module.css'

/** 저장할 PDF 파일 이름. 브라우저는 인쇄할 때 문서 제목을 파일 이름으로 제안한다 */
export const printFileName = (draft: ReportDraft) =>
  `모의의심거래보고서_거래${draft.tx_id}_v${draft.version}_${STATUS_LABEL[draft.status]}`

/**
 * 인쇄 창으로 PDF를 저장할 때만 쓰는 보고서 문서. 화면에는 안 보이고, 인쇄할 때는 이것만 보인다.
 * 색은 밝은 화면 토큰(흰 종이 · 진한 글자)을 그대로 빌려 쓴다.
 */
export function ReportPrint({ draft, onDone }: { draft: ReportDraft; onDone: () => void }) {
  useEffect(() => {
    const title = document.title
    document.title = printFileName(draft)
    const finish = () => { document.title = title; onDone() }
    window.addEventListener('afterprint', finish, { once: true })
    // 문서가 그려진 다음 틀에서 인쇄 창을 연다
    const timer = window.setTimeout(() => window.print(), 0)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('afterprint', finish)
      document.title = title
    }
  }, [draft, onDone])

  return createPortal(
    <div className={'whiteeye-dark ' + styles.root} data-theme="light" data-print-root>
      <header className={styles.head}>
        <h1>모의 의심거래 보고서</h1>
        <p>WhiteEye 의심거래 분석 서비스 · 시행령 제7조 제1항 기재 순서 준용</p>
      </header>
      <dl className={styles.meta}>
        <div><dt>보고서 버전</dt><dd>v{draft.version} · {STATUS_LABEL[draft.status]}</dd></div>
        <div><dt>작성 · 편집</dt><dd>{authorLabel(draft.author)}</dd></div>
        <div><dt>검토 (담당자)</dt><dd>{draft.reviewer ?? '미지정 (검토 대기)'}</dd></div>
        <div><dt>데이터 기준 시각</dt><dd>{draft.as_of.replace('T', ' ').slice(0, 16)}</dd></div>
        <div><dt>이 버전 저장 시각</dt><dd>{draft.created_at.replace('T', ' ').slice(0, 16)}</dd></div>
        <div><dt>보고서 번호</dt><dd>{draft.report_id}</dd></div>
      </dl>
      <ReportSections draft={draft} />
      <p className={styles.disclaimer}><strong>고지:</strong> {draft.disclaimer || REPORT_DISCLAIMER}</p>
      <p className={styles.foot}>합성 데이터로 만든 모의 보고서예요. 실제 금융정보분석원 보고가 아니에요.</p>
    </div>,
    document.body,
  )
}
