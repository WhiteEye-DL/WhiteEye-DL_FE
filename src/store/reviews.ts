import { reactive } from 'vue'
import type { Opinion, Review } from '../types'

/**
 * 담당자 의견 기록. 화면을 바꿔도 남도록 화면 밖에 둔다.
 * 한 거래에 저장할 때마다 한 줄씩 쌓고, 지우거나 덮어쓰지 않는다(누가 언제 무엇을 바꿨는지 남기기 위해).
 * 시안이라 새로고침하면 비워진다. 실제로는 BE 의견 저장 API에 쌓는다.
 */
export const reviewLog = reactive<Record<string, Review[]>>({})

/** 한 번이라도 열어 본 거래 (붓 그림을 처음 한 번만 그리려고 쓴다) */
export const seen = reactive(new Set<string>())

export function latest(caseId: string): Review | undefined {
  const log = reviewLog[caseId]
  return log?.[log.length - 1]
}

/** 의견을 한 줄 더 쌓는다. 처음 저장이면 'new', 이미 있던 의견을 고친 것이면 'edit' */
export function record(caseId: string, opinion: Opinion, reason: string, by = '담당자'): 'new' | 'edit' {
  const log = (reviewLog[caseId] ??= [])
  log.push({ caseId, opinion, reason, by, savedAt: new Date().toISOString() })
  return log.length === 1 ? 'new' : 'edit'
}
