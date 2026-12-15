import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import type { ReportDraft } from '../../types'
import { amountIn, money } from '../../data/sample'
import { LAW_KB_META, REPORT_DISCLAIMER } from '../../data/reviewReports'
import { authorLabel, criterionMark, formatLabel, lawLabel, plainAccounts, plainGenerated, rankScoreText } from '../../ui/plainText'
import { STATUS_LABEL } from './ReportDraftPanel'
import styles from './ReportPrint.module.css'

/** 저장할 PDF 파일 이름. 브라우저는 인쇄할 때 문서 제목을 파일 이름으로 제안한다 */
export const printFileName = (draft: ReportDraft) =>
  `모의의심거래보고서_거래${draft.tx_id}_v${draft.version}_${STATUS_LABEL[draft.status]}`

/** 인용 한 줄: 국내 법령은 「법 이름 조(제목)」, 해외 자료는 이름 + 「법적 근거 아님」 */
const citationLine = (docId: string) => {
  const kb = LAW_KB_META[docId]
  if (!kb) return lawLabel(docId)
  return kb.kind === 'foreign_ref' ? `${kb.law_name} (해외 참고 자료 · 법적 근거 아님)` : `${kb.law_name} ${kb.title}`
}

const at = (iso: string) => iso.replace('T', ' ').slice(0, 16)
const metLabel = (met: boolean | null) => (met === true ? '해당' : met === false ? '미해당' : '판단 불가')
/** 「해당 (24시간 동안 …)」에서 판정 말을 떼고 괄호 안 값만 */
const criterionDetail = (summary: string) =>
  summary.replace(/^(해당|미해당|판단 불가)\s*/, '').replace(/^\((.*)\)$/, '$1') || '—'

/**
 * 인쇄 창으로 PDF를 저장할 때만 쓰는 보고서 문서. 화면에는 안 보이고, 인쇄할 때는 이것만 A4에 나온다.
 * 화면 카드 모양이 아니라 서식 문서 모양: 이름 칸(음영) + 내용 칸 표, 끝에 작성 · 검토 확인란.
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

  const s = draft.sections
  const inst = s['1_institution']
  const when = s['2_date_place']
  const who = s['3_counterparty']
  const tx = s['4_transaction']
  const basis = s['5_suspicion_basis']
  const notes = s['6_analysis_notes']
  const opinion = basis.reviewer_opinion

  return createPortal(
    <div className={'whiteeye-dark ' + styles.root} data-theme="light" data-print-root>
      <p className={styles.mark} aria-hidden="true">모의 보고서</p>

      <header className={styles.head}>
        <div className={styles.headTop}>
          <span>WhiteEye 의심거래 분석 서비스</span>
          <span>합성 데이터 시연 · 실제 보고 아님</span>
        </div>
        <h1>모의 의심거래 보고서</h1>
        <p>「특정 금융거래정보의 보고 및 이용 등에 관한 법률」 시행령 제7조 제1항 기재 순서 준용</p>
      </header>

      <table className={styles.meta}>
        <tbody>
          <tr>
            <th scope="row">보고서 번호</th><td>{draft.report_id}</td>
            <th scope="row">버전 · 상태</th><td>v{draft.version} · {STATUS_LABEL[draft.status]}</td>
          </tr>
          <tr>
            <th scope="row">데이터 기준 시각</th><td>{at(draft.as_of)}</td>
            <th scope="row">이 버전 저장</th><td>{at(draft.created_at)}</td>
          </tr>
        </tbody>
      </table>

      <h2 className={styles.part}><span>1</span>보고기관</h2>
      <table className={styles.form}>
        <tbody>
          <tr><th scope="row">기관명</th><td>{inst.institution_name}</td></tr>
          <tr><th scope="row">담당 부서</th><td>{inst.department}</td></tr>
          <tr><th scope="row">보고 종류</th><td>{inst.report_type}</td></tr>
        </tbody>
      </table>

      <h2 className={styles.part}><span>2</span>거래 일자 · 장소</h2>
      <table className={styles.form}>
        <tbody>
          <tr><th scope="row">거래 시각</th><td>{when.tx_time.replace('T', ' ')}</td></tr>
          <tr><th scope="row">지급 방식</th><td>{formatLabel(when.payment_format)}</td></tr>
          <tr><th scope="row">비고</th><td>{when.channel_note}</td></tr>
        </tbody>
      </table>

      <h2 className={styles.part}><span>3</span>거래 상대방</h2>
      <table className={styles.form}>
        <tbody>
          <tr><th scope="row">보낸 계좌</th><td>{plainAccounts(who.sender)}</td></tr>
          <tr><th scope="row">받은 계좌</th><td>{plainAccounts(who.receiver)}</td></tr>
          {who.related_accounts.length > 0 && (
            <tr><th scope="row">연관 계좌</th><td>{who.related_accounts.map(plainAccounts).join(', ')}</td></tr>
          )}
        </tbody>
      </table>

      <h2 className={styles.part}><span>4</span>거래 내용</h2>
      <table className={styles.form}>
        <tbody>
          <tr><th scope="row">거래 번호</th><td>거래 {tx.tx_id}</td></tr>
          <tr>
            <th scope="row">금액</th>
            <td>
              보냄 {amountIn(tx.amount_paid, tx.payment_currency)} {tx.payment_currency}
              {' → '}받음 {amountIn(tx.amount_received, tx.receiving_currency)} {tx.receiving_currency}
              <b className={styles.usd}>달러 환산 {money(tx.amount_usd)}달러</b>
            </td>
          </tr>
          <tr><th scope="row">직전 24시간</th><td>{tx.aggregates_summary}</td></tr>
        </tbody>
      </table>

      <h2 className={styles.part}><span>5</span>의심 근거</h2>
      <table className={styles.form}>
        <tbody>
          <tr><th scope="row">그날 위험 순위</th><td><b>{rankScoreText(basis.rank_in_day, basis.model_score).rank}</b> ({rankScoreText(basis.rank_in_day, basis.model_score, '위험 점수').score})</td></tr>
          <tr>
            <th scope="row">담당자 결정</th>
            <td>
              {opinion
                ? <><b>{opinion.label}</b> · {opinion.by} · {at(opinion.saved_at)}<span className={styles.reason}>사유: {opinion.reason}</span></>
                : '아직 담당자 결정 미저장'}
            </td>
          </tr>
          <tr><th scope="row">의심 근거 서술</th><td className={styles.narrative}>{plainGenerated(basis.narrative)}</td></tr>
        </tbody>
      </table>
      <table className={styles.criteria}>
        <thead>
          <tr><th scope="col">검토 기준</th><th scope="col">판정</th><th scope="col">이 거래</th></tr>
        </thead>
        <tbody>
          {basis.criteria.map((c) => (
            <tr key={c.id} data-met={c.met === true ? 'yes' : c.met === null ? 'unknown' : 'no'}>
              <td>{criterionMark(c.id)} {c.name}</td>
              <td>{metLabel(c.met)}</td>
              <td>{criterionDetail(c.summary)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className={styles.part}><span>6</span>분석 참고</h2>
      <table className={styles.form}>
        <tbody>
          {notes.related_summary.length > 0 && (
            <tr><th scope="row">관련 거래</th><td><ul>{notes.related_summary.map((line, i) => <li key={i}>{plainAccounts(line)}</li>)}</ul></td></tr>
          )}
          {notes.missing_info.length > 0 && (
            <tr><th scope="row">데이터로 알 수 없는 것</th><td><ul>{notes.missing_info.map((line, i) => <li key={i}>{line}</li>)}</ul></td></tr>
          )}
          {notes.additional_checks.length > 0 && (
            <tr><th scope="row">추가 확인할 것</th><td><ul>{notes.additional_checks.map((line, i) => <li key={i}>{line}</li>)}</ul></td></tr>
          )}
          {draft.citations.length > 0 && (
            <tr><th scope="row">참고 법령 · 자료</th><td><ul>{draft.citations.map((c, i) => <li key={i}>{citationLine(c.doc_id)}</li>)}</ul></td></tr>
          )}
          {notes.reviewer_note && (
            <tr><th scope="row">검토자 보완 메모</th><td>{notes.reviewer_note}</td></tr>
          )}
        </tbody>
      </table>

      <section className={styles.sign} aria-label="작성 · 검토 확인">
        <table>
          <thead><tr><th scope="col">작성 · 편집</th><th scope="col">검토 (담당자)</th><th scope="col">상태</th></tr></thead>
          <tbody>
            <tr>
              <td>{authorLabel(draft.author)}</td>
              <td>{draft.reviewer ?? ''}</td>
              <td>{STATUS_LABEL[draft.status]}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <p className={styles.disclaimer}><strong>고지</strong> {draft.disclaimer || REPORT_DISCLAIMER}</p>
    </div>,
    document.body,
  )
}
