import { useEffect, useState } from 'react'
import { FOREIGN_CRITERIA_REFS, LAW_KB_META, type FilteredAssistView } from '../../data/reviewReports'
import { CRITERIA } from '../../data/sample'
import { splitCitations } from '../live/liveReport'
import { lawLabel, plainAccounts, refEvidence } from '../../ui/plainText'
import type { CaseFacts, Criterion, ReviewAssistResponse } from '../../types'
import { CriterionTip } from '../../ui/CriterionTip'
import { Glass } from '../../ui/Glass'
import styles from './ReportPage.module.css'

type LawText = { law: string; article: string; title: string; effective?: string; text: string }

/** 조문 원문은 크기가 커서(약 250KB) 「상세 정보」를 처음 펼칠 때 따로 읽는다 */
function useLawTexts(open: boolean): Record<string, LawText> | null {
  const [items, setItems] = useState<Record<string, LawText> | null>(null)
  useEffect(() => {
    if (!open || items) return
    let live = true
    void import('../../data/lawTexts.json').then((m) => { if (live) setItems(m.default.items as Record<string, LawText>) })
    return () => { live = false }
  }, [open, items])
  return items
}

const MARK_CHARS = '①②③④⑤'
function criterionOf(evidence: string): Criterion | null {
  const m = /^검토 기준 ([①②③④⑤])/.exec(evidence)
  return m ? (MARK_CHARS.indexOf(m[1]) + 1) as Criterion : null
}

/** 「보낸 계좌 8000A1(11번 은행)」 → 이름 「보낸 계좌」 + 값 「8000A1(11번 은행)」. 숫자로 시작하는 마지막 말부터 값 */
function splitEvidence(item: string): [string, string] {
  const at = item.search(/\s(?=\d)(?!.*\s\d)/)
  return at < 0 ? [item, ''] : [item.slice(0, at), item.slice(at + 1)]
}

/** 문장 아래 근거: 사실은 한 줄에 하나씩(이름 · 값), 검토 기준은 「검토 기준 ①」 칩만 — 값과 판정 조건은 마우스를 올리면 */
function Evidence({ refs, facts }: { refs: readonly string[]; facts: CaseFacts | null }) {
  const items = refEvidence(refs, facts)
  if (items.length === 0) return null
  const crits = items.flatMap((r) => {
    const id = criterionOf(r)
    return id ? [{ r, id }] : []
  })
  const plain = items.filter((r) => !criterionOf(r))
  return (
    <div className={styles.evidence} data-evidence>
      <span className={styles.evidenceLead}>근거</span>
      {plain.length > 0 && (
        <ul className={styles.evidenceList}>
          {plain.map((r) => {
            const [label, value] = splitEvidence(r)
            return <li key={r}><span>{label}</span>{value && <> <b>{value}</b></>}</li>
          })}
        </ul>
      )}
      {crits.length > 0 && (
        <span className={styles.evidenceCrits}>
          {crits.map(({ r, id }) => (
            <CriterionTip key={r} id={id} note={r.replace(/^검토 기준 [①②③④⑤]\s*/, '') || undefined} className={styles.critChip}>
              검토 기준 {MARK_CHARS[id - 1]}
            </CriterionTip>
          ))}
        </span>
      )}
    </div>
  )
}

/** RAG 분석 의견 보조: 사실 · 추론 · 출처 분리, 검증 실패 문장 숨김 · 템플릿 대체 (D-I6 · D-I7) */
export function AssistPanel({ response, filtered, facts = null, showErrorDetails, onToggleErrors, onRetry, sourceLabel }: {
  response: ReviewAssistResponse
  filtered: FilteredAssistView | null
  /** 근거에 값을 붙일 거래 사실. 없으면 이름만 */
  facts?: CaseFacts | null
  showErrorDetails: boolean
  onToggleErrors: () => void
  onRetry: () => void
  /** 분석 의견을 만든 방식(BE의 mode). 시연은 「저장본」 */
  sourceLabel?: string | null
}) {
  const assist = response.ai_assist
  const { domestic, foreign } = splitCitations(filtered?.visibleCitations ?? [], (id) => LAW_KB_META[id]?.kind)
  const generator = assist ? `만든 방식 ${assist.generator.mode} · 프롬프트 ${assist.generator.prompt_version}` : undefined
  const [detailsOpen, setDetailsOpen] = useState(false)
  const lawTexts = useLawTexts(detailsOpen)

  return (
    <Glass title="AI 분석 의견" detail={<span title={generator}>{sourceLabel ?? '시연용 예시'}</span>}>
      {sourceLabel && (
        <p className={styles.note} role="note" data-source={sourceLabel}>
          <span className={styles.tplBadge}>{sourceLabel}</span>
          {sourceLabel === '저장본' ? ' 미리 만들어 검증을 통과한 분석 의견을 보여 줘요(시연 중 새로 생성하지 않음).' : null}
        </p>
      )}
      {response.status === 'pending' && (
        <div className={styles.stateBox} role="status">
          <p>분석 의견과 근거를 생성하고 검증하는 중입니다...</p>
        </div>
      )}

      {response.status === 'failed' && (
        <div className={styles.stateBox} data-tone="risk" role="alert">
          <p><b>생성 실패:</b> {response.validation.issues[0]?.message ?? '분석 의견을 불러오지 못했습니다.'}</p>
          <button type="button" className={styles.button} onClick={onRetry}>다시 시도</button>
        </div>
      )}

      {filtered && assist && (
        <>
          {filtered.hiddenErrors.length > 0 && (
            <div className={styles.banner} role="alert">
              <div className={styles.bannerTop}>
                <strong>
                  ⚠ 검증 오류 {filtered.hiddenErrors.length}건 감지 — 실패한 문장은 기본 숨김 처리되었습니다
                </strong>
                <button type="button" className={styles.button} onClick={onToggleErrors}>
                  {showErrorDetails ? '오류 상세 접기' : '오류 내역 보기'}
                </button>
              </div>
              {showErrorDetails && (
                <ul className={styles.errList}>
                  {filtered.hiddenErrors.map((iss, idx) => (
                    <li key={idx}><code>{iss.where}</code> · <code>{iss.code}</code>: {iss.message}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {filtered.usedTemplateFallback && (
            <p className={styles.fallback} role="note">
              사실 문장이 전부 검증에 실패하여 <b>거래 사실로 만든 기본 문장</b>으로 자동 대체했습니다.
            </p>
          )}

          <div className={styles.stack}>
            <section className={styles.block} aria-label="사실 문장">
              <h3 className={styles.subhead}>
                사실
                {filtered.usedTemplateFallback && <span className={styles.tplBadge}>기본 템플릿 대체됨</span>}
              </h3>
              <ul className={styles.sentences}>
                {filtered.visibleFacts.map((f, i) => (
                  <li key={i}>
                    <p>{plainAccounts(f.text)}</p>
                    <Evidence refs={f.refs} facts={facts} />
                  </li>
                ))}
              </ul>
            </section>

            <section className={styles.block} aria-label="추론 및 해석">
              <h3 className={styles.subhead}>추론 · 해석 <small className={styles.note}>단정하지 않음</small></h3>
              {filtered.visibleInferences.length > 0 ? (
                <ul className={styles.sentences}>
                  {filtered.visibleInferences.map((inf, i) => (
                    <li key={i}>
                      <p>{plainAccounts(inf.text)}</p>
                      <Evidence refs={inf.basis_refs} facts={facts} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.muted}>검증을 통과한 추론 문장이 없어 숨김 처리되었습니다.</p>
              )}
            </section>
          </div>

          <h3 className={styles.subhead}>관련 근거와 참고 출처</h3>
          <div className={styles.stack}>
            <section className={styles.block}>
              <h4>국내 법령</h4>
              {domestic.length > 0 ? (
                <ul className={styles.citations}>
                  {domestic.map((c) => {
                    const kb = LAW_KB_META[c.doc_id]
                    return (
                      <li key={c.doc_id}>
                        <div className={styles.citTop}>
                          <strong className={styles.lawName}>{kb ? `${kb.law_name} ${kb.title}` : lawLabel(c.doc_id)}</strong>
                          {c.article && <span className={styles.article}>{c.article}</span>}
                          <span className={styles.note}>{c.purpose}</span>
                        </div>
                        {kb?.effective_date && <p className={styles.kbMeta}>시행 {kb.effective_date}</p>}
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className={styles.muted}>표시할 국내 법령 인용이 없습니다.</p>
              )}
              {domestic.length > 0 && (
                <details className={styles.idDetails} onToggle={(e) => setDetailsOpen(e.currentTarget.open)}>
                  <summary onClick={() => setDetailsOpen(true)}>상세 정보</summary>
                  {domestic.map((c) => {
                    const law = lawTexts?.[c.doc_id]
                    return (
                      <div key={c.doc_id} className={styles.lawSource}>
                        <p className={styles.lawSourceHead}>{law ? `${law.law} ${law.article}(${law.title})` : lawLabel(c.doc_id)}{c.article ? ` — 인용 ${c.article}` : ''}</p>
                        {law ? <pre className={styles.lawText}>{law.text}</pre>
                          : <p className={styles.muted}>{lawTexts ? '이 조문의 원문은 지식베이스에 없어요.' : '원문을 읽는 중이에요.'}</p>}
                        <p className={styles.kbMeta}>출처 ID {c.doc_id}{law?.effective ? ` · 시행 ${law.effective}` : ''}</p>
                      </div>
                    )
                  })}
                </details>
              )}
            </section>

            <section className={styles.block} data-tone="dim">
              <h4>해외 참고 자료 (법적 근거 아님)</h4>
              {foreign.length > 0 ? (
                <ul className={styles.citations}>
                  {foreign.map((c) => {
                    const kb = LAW_KB_META[c.doc_id]
                    return (
                      <li key={c.doc_id}>
                        <div className={styles.citTop}>
                          <strong className={styles.lawName}>{kb?.law_name ?? lawLabel(c.doc_id)}</strong>
                          <span className={styles.note}>{c.purpose}</span>
                        </div>
                        {kb?.summary && <p className={styles.kbMeta}>{kb.summary}</p>}
                        {kb?.location && <p className={styles.kbMeta}>볼 곳: {kb.location}</p>}
                        {kb?.url && (
                          <p className={styles.kbMeta}>
                            {kb.title} · <a href={kb.url} target="_blank" rel="noopener noreferrer">원문 보기(영문)</a>
                          </p>
                        )}
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className={styles.muted}>해외 참고 자료 없음.</p>
              )}
              {foreign.length > 0 && (
                <details className={styles.idDetails}>
                  <summary>상세 정보</summary>
                  {foreign.map((c) => {
                    const kb = LAW_KB_META[c.doc_id]
                    return (
                      <div key={c.doc_id} className={styles.lawSource}>
                        <p className={styles.lawSourceHead}>{kb?.law_name ?? lawLabel(c.doc_id)}</p>
                        {kb?.location && <p className={styles.kbMeta}>{kb.location}</p>}
                        <p className={styles.kbMeta}>출처 ID {c.doc_id}</p>
                      </div>
                    )
                  })}
                </details>
              )}
              <details className={styles.idDetails}>
                <summary>검토 기준별 해외 참고 위치</summary>
                <ul className={styles.plain}>
                  {FOREIGN_CRITERIA_REFS.flatMap((ref) => ref.places.map((place) => (
                    <li key={ref.name + place.where}>
                      <a href={ref.url} target="_blank" rel="noopener noreferrer">{ref.name}</a>{' '}
                      {place.where} — {place.criteria.map((n) => `${MARK_CHARS[n - 1]} ${CRITERIA[n]}`).join(' · ')}
                    </li>
                  )))}
                </ul>
                <p className={styles.kbMeta}>비슷한 유형을 설명할 때만 참고해요. 기준의 수치(24시간 · 3곳 · 5배 등)는 해외 자료가 아니라 이 서비스가 정한 값이에요.</p>
              </details>
            </section>
          </div>

          <div className={styles.stack}>
            <section className={styles.block}>
              <h4>확인하지 못한 정보</h4>
              <ul className={styles.plain}>{filtered.visibleMissingInfo.map((m, i) => <li key={i}>{m}</li>)}</ul>
            </section>
            <section className={styles.block}>
              <h4>추가 확인 사항</h4>
              <ul className={styles.plain}>{filtered.visibleAdditionalChecks.map((a, i) => <li key={i}>{a}</li>)}</ul>
            </section>
          </div>
        </>
      )}
    </Glass>
  )
}
