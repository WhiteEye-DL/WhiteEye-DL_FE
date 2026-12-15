import { LAW_KB_META, type FilteredAssistView } from '../../data/reviewReports'
import { splitCitations } from '../live/liveReport'
import { lawLabel, plainAccounts, refLabels } from '../../ui/plainText'
import type { ReviewAssistResponse } from '../../types'
import { Glass } from '../../ui/Glass'
import styles from './ReportPage.module.css'

/** RAG 분석 의견 보조: 사실 · 추론 · 출처 분리, 검증 실패 문장 숨김 · 템플릿 대체 (D-I6 · D-I7) */
export function AssistPanel({ response, filtered, showErrorDetails, onToggleErrors, onRetry, sourceLabel }: {
  response: ReviewAssistResponse
  filtered: FilteredAssistView | null
  showErrorDetails: boolean
  onToggleErrors: () => void
  onRetry: () => void
  /** 분석 의견을 만든 방식(BE의 mode). 시연은 「저장본」 */
  sourceLabel?: string | null
}) {
  const assist = response.ai_assist
  const { domestic, foreign } = splitCitations(filtered?.visibleCitations ?? [], (id) => LAW_KB_META[id]?.kind)
  const citationIds = [...domestic, ...foreign].map((c) => c.doc_id)
  const generator = assist ? `만든 방식 ${assist.generator.mode} · 프롬프트 ${assist.generator.prompt_version}` : undefined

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

          <div className={styles.split}>
            <section className={styles.block} aria-label="사실 문장">
              <h3 className={styles.subhead}>
                사실
                {filtered.usedTemplateFallback && <span className={styles.tplBadge}>기본 템플릿 대체됨</span>}
              </h3>
              <ul className={styles.sentences}>
                {filtered.visibleFacts.map((f, i) => (
                  <li key={i}>
                    <p>{plainAccounts(f.text)}</p>
                    <div className={styles.refs}>{refLabels(f.refs).map((r) => <code key={r}>{r}</code>)}</div>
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
                      <div className={styles.refs}>{refLabels(inf.basis_refs).map((r) => <code key={r}>{r}</code>)}</div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.muted}>검증을 통과한 추론 문장이 없어 숨김 처리되었습니다.</p>
              )}
            </section>
          </div>

          <h3 className={styles.subhead}>관련 근거와 참고 출처</h3>
          <div className={styles.split}>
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
              {citationIds.length > 0 && (
                <details className={styles.idDetails}>
                  <summary>상세 정보</summary>
                  <p>인용 출처 ID: {citationIds.join(' · ')}</p>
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
                        {kb && <p className={styles.kbMeta}>요약 · 참고 링크</p>}
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className={styles.muted}>해외 참고 자료 없음.</p>
              )}
            </section>
          </div>

          <div className={styles.split}>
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
