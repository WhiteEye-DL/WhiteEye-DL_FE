/**
 * 경보별 대응 절차 — BE `docs/runbook.md`(main) 와 `ops/alerts.yml` · `ops/rules/slo.yml` 을 옮겨 적었다.
 * 화면은 무엇을 보고 어떻게 복구하는지만 안내하고, 실제 명령은 운영자가 터미널에서 실행한다.
 */
const RUNBOOK = 'https://github.com/WhiteEye-DL/WhiteEye-DL_BE/blob/main/docs/runbook.md'
export const POSTMORTEM_URL = 'https://github.com/WhiteEye-DL/WhiteEye-DL_BE/blob/main/docs/postmortem_scorer.md'

export type Severity = 'page' | 'ticket'
export type Team = 'ops' | 'compliance'

export type RunbookEntry = {
  /** 같은 규칙 경보가 여러 날짜로 겹칠 때 묶음 제목 */
  name: string
  severity: Severity
  team: Team
  meaning: string
  look: string
  causes?: string[]
  steps: string[]
  rollback?: string
  url?: string
}

export const SEVERITY_TEXT: Record<Severity, string> = { page: '바로 대응', ticket: '업무 시간에 처리' }
export const TEAM_TEXT: Record<Team, string> = { ops: '운영', compliance: '준법감시' }

const freshnessSteps = [
  '`docker compose ps`로 확인하고, 죽은 서비스가 있으면 `docker compose start <이름>`으로 다시 켜요',
  '재생 속도가 1시간이면 10분으로 낮춰요 (`POST /api/replay/speed`)',
  '쌓인 메시지가 0으로 돌아오고 처리 지연이 5초 아래로 내려오는지 봐요',
]

export const RUNBOOK_ENTRIES: Record<string, RunbookEntry> = {
  WhiteEyeFreshnessBurnFast: {
    name: '신선도 오류 예산을 빠르게 쓰는 중',
    severity: 'page',
    team: 'ops',
    meaning: '오류 예산(처리 1%까지는 5초를 넘어도 됨)을 평소의 14.4배 속도로 쓰고 있어요. 최근 1분 · 5분 모두 처리의 14.4% 넘게 5초를 넘겼다는 뜻이고, 이대로면 재생 1회의 예산을 몇 분 안에 다 써요.',
    look: 'Kafka에 쌓인 메시지 → 단계별 처리 시간(95%가 이 안에 끝나는 값) → 처리 지연',
    causes: ['점수 계산(scorer)이 죽었거나 멈춤 (scorer 앞에 쌓인 메시지가 계속 늘어남)', '1시간 속도 — 부하 시험 조건이라 SLO 대상 아님', '노트북 자원 부족 (Docker 메모리)'],
    steps: freshnessSteps,
    rollback: '해당 없음. 재생은 처음부터 다시 할 수 있고, 지연 중에도 화면에 미래 거래는 보이지 않아요.',
    url: RUNBOOK + '#whiteeyefreshnessburnfast',
  },
  WhiteEyeFreshnessBurnSlow: {
    name: '신선도 오류 예산을 천천히 쓰는 중',
    severity: 'ticket',
    team: 'ops',
    meaning: '오류 예산을 평소의 6배 속도로 쓰고 있어요(최근 5분 · 30분 모두 처리의 6% 넘게 5초 초과). 빠른 소진은 아니지만 지연이 계속 생겨요.',
    look: '단계별 처리 시간(95%가 이 안에 끝나는 값, 어느 단계가 1초 예산을 쓰는지) · 초당 거래 수',
    causes: ['데이터가 커졌는데 보내기 · scorer 처리량이 못 따라감', '다른 프로그램이 CPU를 씀'],
    steps: ['`scripts/bench_pipeline.py`로 같은 조건을 재현해 숫자를 남겨요', '한 가지만 바꿔 다시 재고 결과를 `docs/운영기록.md`에 적어요'],
    rollback: '설정을 바꿨다면 이전 커밋으로 되돌리고 같은 조건으로 다시 재요.',
    url: RUNBOOK + '#whiteeyefreshnessburnslow',
  },
  WhiteEyeScorerLag: {
    name: '점수 붙이기가 밀림',
    severity: 'page',
    team: 'ops',
    meaning: 'scorer 처리 지연이 300초를 넘었어요. 잠정 목록과 관련 거래가 그 시각에 멈춰 있어요.',
    look: 'scorer 앞에 쌓인 메시지 · 처리 지연',
    steps: freshnessSteps,
    rollback: '신선도 빠른 소진 경보와 같아요. 재생은 처음부터 다시 할 수 있어요.',
    url: RUNBOOK + '#whiteeyefreshnessburnfast',
  },
  WhiteEyeIntegrityBroken: {
    name: '결과 정합성이 깨짐',
    severity: 'page',
    team: 'ops',
    meaning: '결과가 틀렸어요. 누락 · 미래 근거 · 마감 불일치 중 하나 이상이 0이 아니에요.',
    look: '정합성 칸 → 어느 숫자인지 확인',
    causes: ['누락: scorer가 offset을 커밋한 뒤 보내기 전에 죽음', '미래 근거: 기준 시각 대신 재생 시각을 쓴 코드 변경', '마감 불일치: 서빙 파일과 scorer가 읽는 점수 파일이 다름'],
    steps: [
      '`docker compose logs scorer audit api --since 10m`으로 최근 10분 기록을 봐요',
      '누락이면 audit의 `alert_log`에서 빠진 거래 번호를 확인해요',
      '서빙 파일을 바꿨다면 볼륨을 지우고(`docker compose down -v`) 다시 올려요',
      '같은 날을 다시 재생해 네 숫자가 0인지 확인해요',
    ],
    rollback: '원인이 코드 변경이면 이전 이미지 태그로 되돌려요 (`scripts/deploy.sh`).',
    url: RUNBOOK + '#whiteeyeintegritybroken',
  },
  WhiteEyeRuleOutsideUnreviewed: {
    name: '목록 밖 규칙 경보 미검토',
    severity: 'ticket',
    team: 'compliance',
    meaning: '목록 밖 규칙 경보가 아직 검토되지 않았어요. 시스템 장애가 아니라 업무 알림이에요.',
    look: '오늘 검토 › 목록 밖 규칙 경보 탭',
    steps: ['오늘 검토 › 「목록 밖 규칙 경보」 탭에서 아직 의견이 없는 경보를 열어 의견을 남겨요'],
  },
  WhiteEyePendingAfterClose: {
    name: '마감 목록에 미검토 거래가 남음',
    severity: 'ticket',
    team: 'compliance',
    meaning: '24시 마감 뒤에도 확정 목록에 미검토 거래가 남아 있어요. 업무 알림이에요.',
    look: '오늘 검토 › 남은 검토',
    steps: ['오늘 검토에서 의견이 없는 거래부터 처리해요'],
  },
}

/** 최근 장애 기록 — BE `docs/postmortem_scorer.md` (2026-12-09 scorer 중단 실험) */
export const LAST_INCIDENT = {
  title: 'scorer 중단 · 복구 실험',
  date: '2026-12-09',
  condition: '가짜 데이터 하루를 10분 속도로 재생하다가 scorer를 강제로 멈추고 45초 뒤 다시 켬',
  timeline: [
    { time: '13:40:38', text: 'scorer 강제 종료 — 처리 시각이 11:20에서 멈춤' },
    { time: '13:40:59', text: '신선도 경보 2개 발화 (빠른 · 느린 소진)' },
    { time: '13:41:52', text: 'scorer 다시 시작' },
    { time: '13:42:03', text: '쌓인 메시지를 처리해 지연 0초 · 확정 목록 20건' },
  ],
  results: [
    { label: '최대 처리 지연', value: '76.8초' },
    { label: '재시작 뒤 회복', value: '11.0초' },
    { label: '누락 · 중복 · 미래 근거 · 마감 불일치', value: '모두 0' },
  ],
}
