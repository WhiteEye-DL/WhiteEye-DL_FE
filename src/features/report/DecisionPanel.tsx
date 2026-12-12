import type { FormEvent } from 'react'
import { aiRecommendationLabel } from '../../data/reviewReports'
import { OPINIONS } from '../../data/sample'
import type { AiRecommendation, Opinion, Review } from '../../types'
import { DecisionStamp } from '../../ui/DecisionStamp'
import { Glass } from '../../ui/Glass'
import styles from './ReportPage.module.css'

/** AI 권고 vs 담당자 최종 결정 (D-I4): 이름 · 화면 · 저장 필드를 나누고, AI 권고로 미리 채우지 않는다 */
export function DecisionPanel({
  recommendation, savedReview, author, opinion, reason, savedMessage, saving = false, stampKey = 0,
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
  onAuthor: (value: string) => void
  onOpinion: (value: Opinion) => void
  onReason: (value: string) => void
  onSubmit: (event: FormEvent) => void
}) {
  return (
    <Glass title="AI 권고와 담당자 결정" detail="AI 권고는 결정 칸에 채워지지 않아요">
      <div className={styles.split}>
        <section className={styles.block} data-tone="dim">
          <span className={styles.label}>AI 권고 · 참고용</span>
          {recommendation ? (
            <>
              <p className={styles.recValue}>{aiRecommendationLabel(recommendation)}</p>
              <code>{recommendation}</code>
              <p className={styles.muted}>
                AI 권고일 뿐 담당자 결정이 아닙니다. 아래 담당자 의견 칸에 자동으로 채워지지 않습니다.
              </p>
            </>
          ) : (
            <p className={styles.muted}>심사 의견 대기/실패 상태입니다.</p>
          )}
        </section>

        <form className={styles.block} data-tone="hi" onSubmit={onSubmit}>
          <span className={styles.label}>담당자 결정 (BE <code>opinion</code>)</span>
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
          <textarea rows={2} value={reason} onChange={(e) => onReason(e.target.value)}
            placeholder="담당자 판단 사유를 입력하세요 (필수)" aria-label="담당자 판단 사유" />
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
