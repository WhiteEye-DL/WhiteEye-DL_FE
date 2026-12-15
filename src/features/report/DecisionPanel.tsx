import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { aiRecommendationLabel } from '../../data/reviewReports'
import { OPINIONS } from '../../data/sample'
import type { AiRecommendation, CaseFacts, Opinion, Review } from '../../types'
import { DecisionStamp } from '../../ui/DecisionStamp'
import { Glass } from '../../ui/Glass'
import styles from './ReportPage.module.css'
import { reasonDraft, reasonOptions } from './reasonDraft'

/** AI 권고 vs 담당자 최종 결정 (D-I4): 이름 · 화면 · 저장 필드를 나누고, AI 권고로 미리 채우지 않는다 */
export function DecisionPanel({
  recommendation, savedReview, author, opinion, reason, savedMessage, saving = false, stampKey = 0, facts = null,
  onAuthor, onOpinion, onReason, onSubmit,
}: {
  recommendation: AiRecommendation | null
  savedReview: Review | undefined
  author: string
  opinion: Opinion | null
  reason: string
  savedMessage: string | null
  /** 저장 중이면 버튼을 잠가 같은 의견이 BE 이력에 두 줄 남지 않게 한다 */
  saving?: boolean
  /** 저장이 성공할 때마다 1씩 늘어 각인 모션을 다시 재생한다 */
  stampKey?: number
  /** 사유 입력 도움에 쓸 거래 사실. 없으면 도움 칸을 안 보인다 */
  facts?: CaseFacts | null
  onAuthor: (value: string) => void
  onOpinion: (value: Opinion) => void
  onReason: (value: string) => void
  onSubmit: (event: FormEvent) => void
}) {
  const options = useMemo(() => reasonOptions(facts), [facts])
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => setPicked(new Set()), [facts?.case_id])
  const toggle = (key: string) => setPicked((prev) => {
    const next = new Set(prev)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })
  const insert = () => {
    const draft = reasonDraft(options.filter((o) => picked.has(o.key)))
    if (!draft) return
    onReason(reason.trim() ? `${reason}\n${draft}` : draft)
    setPicked(new Set())
  }

  return (
    <Glass title="AI 권고와 담당자 결정" detail="AI 권고는 결정 칸에 채워지지 않아요">
      <div className={styles.stack}>
        <section className={styles.block} data-tone="dim">
          <span className={styles.label}>AI 권고 · 참고용</span>
          {recommendation ? (
            <>
              <p className={styles.recValue}>{aiRecommendationLabel(recommendation)}</p>
              <p className={styles.muted}>
                AI 권고일 뿐 담당자 결정이 아닙니다. 담당자 결정 칸에 자동으로 채워지지 않습니다.
              </p>
            </>
          ) : (
            <p className={styles.muted}>분석 의견 대기/실패 상태입니다.</p>
          )}
        </section>

        <form className={styles.block} data-tone="hi" onSubmit={onSubmit}>
          <span className={styles.label}>담당자 결정</span>
          <label className={styles.field}>
            <span>의견 작성자</span>
            <input type="text" value={author} onChange={(e) => onAuthor(e.target.value)} placeholder="의견 작성자 이름" />
          </label>
          <div className={styles.choices} role="radiogroup" aria-label="담당자 결정">
            {OPINIONS.map((o) => (
              <button key={o.value} type="button" role="radio" aria-checked={opinion === o.value}
                onClick={() => onOpinion(o.value)}>
                {o.label}
              </button>
            ))}
          </div>
          <textarea rows={3} value={reason} onChange={(e) => onReason(e.target.value)}
            placeholder="담당자 판단 사유를 입력하세요 (필수)" aria-label="담당자 판단 사유" />
          {options.length > 0 && (
            <details className={styles.reasonHelp}>
              <summary><span>사유 입력 도움</span> <small>근거를 골라 문장으로 넣기</small></summary>
              <p className={styles.muted}>고른 사실만 보고 어투 문장으로 사유 칸 끝에 넣어요. 결정은 직접 고르고, 넣은 문장은 고칠 수 있어요.</p>
              <ul className={styles.reasonOptions}>
                {options.map((o) => (
                  <li key={o.key}>
                    <label>
                      <input type="checkbox" checked={picked.has(o.key)} onChange={() => toggle(o.key)} />
                      <span><b>{o.title}</b>{o.detail && <small>{o.detail}</small>}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <button type="button" className={styles.button} disabled={picked.size === 0} onClick={insert}>
                {picked.size ? `고른 근거 ${picked.size}개로 문장 넣기` : '근거를 고르면 문장을 넣을 수 있어요'}
              </button>
            </details>
          )}
          <div className={styles.foot}>
            <button type="submit" className={styles.primary} disabled={!opinion || !reason.trim() || saving}>
              {saving ? '저장 중…' : savedReview ? '담당자 결정 수정 저장' : '담당자 결정 저장'}
            </button>
            {savedReview && (
              <DecisionStamp key={stampKey} opinion={savedReview.opinion} by={savedReview.by} animate={stampKey > 0} />
            )}
            {savedMessage && <span className={styles.ok}>{savedMessage}</span>}
          </div>
        </form>
      </div>
    </Glass>
  )
}
