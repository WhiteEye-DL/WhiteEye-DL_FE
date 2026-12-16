import { useEffect, useState } from 'react'
import { getModels, type ModelCard as Card } from '../../api'
import { POOLED, SCENARIOS, STATUS_LABEL } from './research'
import styles from './ModelCard.module.css'

const MISSING = '적혀 있지 않음'

type State = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; card: Card | undefined }

function viewName(card: Card) {
  if (card.view_bank === undefined) return MISSING
  return card.view_bank === null ? '전체 은행' : `${card.view_bank} 은행`
}

/** 지금 검토 목록의 점수를 낸 모델. 카드에 없는 값은 추측하지 않고 「적혀 있지 않음」으로 둔다. */
export function ModelCard({ modelRunId }: { modelRunId: string }) {
  const [state, setState] = useState<State>({ kind: 'loading' })
  useEffect(() => {
    const controller = new AbortController()
    setState({ kind: 'loading' })
    getModels(controller.signal)
      .then((cards) => {
        if (!controller.signal.aborted) setState({ kind: 'ready', card: cards.find((card) => card.model_run_id === modelRunId) })
      })
      .catch(() => { if (!controller.signal.aborted) setState({ kind: 'failed' }) })
    return () => controller.abort()
  }, [modelRunId])

  const card = state.kind === 'ready' ? state.card : undefined
  if (!card) {
    return (
      <details className={styles.card}>
        <summary>
          모델 정보
          {state.kind === 'loading' && <small> 읽는 중</small>}
          {state.kind === 'failed' && <small> 모델 카드를 읽지 못했어요</small>}
          {state.kind === 'ready' && <small> 이 모델의 모델 카드가 없어요</small>}
        </summary>
        <div className={styles.body}>
          <dl><dt>모델 버전 이름</dt><dd>{modelRunId}</dd></dl>
        </div>
      </details>
    )
  }

  const metrics = Object.entries(card.val_metrics).map(([name, value]) => `${name} ${value.toFixed(3)}`).join(' · ')
  return (
    <details className={styles.card}>
      <summary>
        모델 <b>{card.model}</b>
        <span className={styles.status}>{card.status ? STATUS_LABEL[card.status] : `상태 ${MISSING}`}</span>
        <small className={styles.more}>상세 정보</small>
      </summary>
      <div className={styles.body}>
      <dl>
        <dt>모델 버전 이름</dt><dd>{card.model_run_id}</dd>
        <dt>조건</dt><dd>{[...SCENARIOS, POOLED].find((item) => item.key === card.scenario)?.label ?? MISSING}</dd>
        <dt>관측 범위</dt><dd>{viewName(card)}</dd>
        <dt>학습 기간</dt><dd>{card.train_period ?? MISSING}</dd>
        <dt>데이터</dt><dd>{card.data_version}</dd>
        <dt>검증 지표</dt><dd>{metrics || MISSING}</dd>
      </dl>
      {card.note && <p>{card.note}</p>}
      <p>점수는 검토 순서를 정하는 값이고, 자금세탁을 확정하지 않아요. 검증 지표는 모델을 만들 때 잰 값이라 이 목록의 적중률이 아니에요.</p>
      </div>
    </details>
  )
}
