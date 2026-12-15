<div align="center">

# 🎨 WhiteEye-DL_FE

**의심거래 분석 서비스 · 연구 결과 화면**

주제: 금융기관의 자금세탁 탐지 한계 분석 및 개선 방안

![기간](https://img.shields.io/badge/%EA%B8%B0%EA%B0%84-2026.12.08%20~%2012.18-0A0A0A?style=flat-square) ![역할](https://img.shields.io/badge/%EB%8B%B4%EB%8B%B9-%EC%84%9C%EB%B9%84%EC%8A%A4-FF5A4E?style=flat-square) ![branch](https://img.shields.io/badge/PR-main%20%E2%86%90%20feat%2F-6B6B6B?style=flat-square)

![React](https://img.shields.io/badge/React-0A0A0A?style=flat-square&logo=react&logoColor=61DAFB) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white) ![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white)

**[화면 시안 열기](https://whiteeye-six.vercel.app/)** · [프로젝트 안내](https://whiteeye-dl.github.io/) · [조직](https://github.com/WhiteEye-DL) · [AI](https://github.com/WhiteEye-DL/WhiteEye-DL_AI) · [BE](https://github.com/WhiteEye-DL/WhiteEye-DL_BE)

</div>

---

은행 한 곳이 볼 수 있는 거래만으로 자금세탁을 얼마나 찾을 수 있는지, 그리고 모델을 고치면 같은 조사량에서 얼마나 더 찾는지를 다루는 프로젝트의 서비스 화면이에요. 최종 모델 점수를 담당자 업무에 연결해요.

- **의심거래 분석**: 담당자가 **오늘 검토**에서 거래를 고르고 관련 거래 · 의심 정황 · 거래 사실을 확인한 뒤, **우선 보고 검토 / 추가 조사 / 제외** 의견과 사유를 남겨요. RAG 분석 의견과 모의 의심거래 보고서(STR) 초안도 이어서 다뤄요
- **연구 결과 화면**: 모델별 같은 조사량 대비 탐지 결과, 같은 거래를 은행 관측 범위와 전체 참고 범위로 비교하는 화면이에요(작업 중)

> ⚠️ 점수는 **검토 우선순위용**이에요. 최종 판단은 담당자가 하고, AI 의견과 담당자 판단은 따로 기록해요. 범죄 확정 · 거래 차단 · 실제 FIU 보고는 하지 않아요.

BE가 떠 있으면 화면은 BE API와 WebSocket으로 동작해요. BE가 없으면 `src/data/sample.ts`의 시연 데이터로 돌고, 화면에 「시연 데이터」라고 이유와 함께 표시해요.

## 🧭 화면과 BE 연동 기준

과거 거래를 재생하면 처리된 시각까지의 잠정 목록을 보여 줘요. 하루 마감 후에는 모델 위험도 상위 K건 확정 목록을 보고, 모의 규칙에 해당하지만 상위 K 밖에 있는 거래는 별도 탭에서 확인해요.

| 화면 | 표시·조작 | 연결할 API |
|---|---|---|
| 거래 흐름 | 재생 날짜·시작 시각·배속, 처리 시각과 잠정 목록 | `GET /api/days` · `POST /api/replay/load` · `POST /api/replay/play` · `POST /api/replay/pause` · `POST /api/replay/speed` · `GET /api/replay/state` · `WS /ws/replay` |
| 오늘 검토 | 상위 K 확정 목록 · 목록 밖 규칙 경보 | `GET /api/days/{day}/queue` · `GET /api/days/{day}/rule-outside` |
| 거래 상세·의견 | 관련 거래와 2D 관계망 · 의견·사유 · 변경 이력 | `GET /api/transactions/{tx_id}/related` · `POST /api/reviews` · `GET /api/reviews?day={day}` · `GET /api/reviews/{tx_id}/history` |
| 준법감시 | Grafana 준법감시 대시보드 새 탭 | `VITE_GRAFANA_URL` |

[BE API 계약](https://github.com/WhiteEye-DL/WhiteEye-DL_BE/blob/main/docs/API.md) · [응답 예시](https://github.com/WhiteEye-DL/WhiteEye-DL_BE/tree/main/docs/mock)

로컬 개발 서버는 기본적으로 `http://127.0.0.1:8000`으로 `/api`와 `/ws`를 전달해요. 로컬 프록시 대상은 `.env.local`의 `WHITEEYE_API_TARGET`으로 바꿀 수 있어요. 프런트엔드와 BE를 분리 배포하면 `VITE_API_BASE_URL`에는 `https://be.example.com/api`처럼 REST의 경로 접두어를, `VITE_WS_URL`에는 `wss://be.example.com/ws/replay`처럼 WebSocket 전체 주소를 설정하세요. 비워 두면 같은 출처를 사용해요. 설정 예시는 `.env.example`에 있어요. 준법감시 메뉴를 활성화하려면 `VITE_GRAFANA_URL`에 대시보드 주소(예: `http://localhost:3000/d/whiteeye-compliance`)를 넣으세요. 테스트는 `npm test`로 실행해요. PR과 main 푸시마다 GitHub Actions(`.github/workflows/ci.yml`)가 테스트와 타입 검사 · 빌드를 돌려요. 공개 체험 서버(BE `WHITEEYE_PUBLIC_DEMO=1`)에서는 화면이 브라우저마다 방문자 ID를 만들어 요청에 붙여요 — 청중의 의견 · 보고서는 자기 브라우저에만 보여요. 발표자는 같은 주소에 `#/flow?presenter=<키>`를 붙여 한 번 열면(예: `https://whiteeye-six.vercel.app/#/flow?presenter=<키>`, 그 탭에만 저장, 주소창에서 지워짐) 재생을 조작할 수 있어요. 키는 꼭 `#` 뒤에 붙여요 — `#` 뒤는 서버로 가지 않아 접속 기록에 남지 않아요.

## 🎨 화면 톤

| | |
|---|---|
| 바탕 · 글자 | 흰 바탕 + 검정 (`#0A0A0A`) |
| 강조 | 위험 표시는 빨강 하나 (`#FF5A4E`) |
| 관계망 | SVG로 직접 그린 붓 획 — 고른 거래는 빨강, 돈이 움직인 순서대로 번호 |

## 🧰 기술 스택

| 구분 | 기술 | 상태 |
|---|---|:---:|
| 화면 | **React + TypeScript** (Vite) | 확정 |
| 관계망 그리기 | SVG 직접 그리기 | 시안 |
| 3D (발표) | 검토 중 | 계획 |
| 배포 | [Vercel 화면 시안](https://whiteeye-six.vercel.app/) | 예시 데이터 시안 배포 |

> main에 합치면 Vercel이 자동으로 다시 배포해요.
>
> 실행: `npm install` → `npm run dev` (http://localhost:5173).
>
> 발표 시연: `Dockerfile`로 만든 화면이 `/api` · `/ws` · `/prom`을 같은 주소에서 BE와 Prometheus로 전달해요. 실행은 BE [`docs/시연.md`](https://github.com/WhiteEye-DL/WhiteEye-DL_BE/blob/main/docs/%EC%8B%9C%EC%97%B0.md)를 따라요.

## 🌿 브랜치 · PR

- 기본 브랜치는 `main`이에요. 작업 브랜치에서 변경하고 PR로 `main`에 반영합니다.
- 브랜치는 `종류/내용`(예: `feat/evidence-highlight`) — 종류(`feat` `fix` `docs` `refactor` `design`)대로 PR 라벨이 자동으로 붙어요.
- PR 제목은 **`[종류/이름] 내용`** — 예: `[feat/seongjin] 관계망 근거 거래 강조`
- 커밋 예: `feat: S-02 관계망에 근거 거래 강조`
- 전체 규칙: [GitHub 컨벤션](https://github.com/WhiteEye-DL/.github/blob/main/CONTRIBUTING.md)

<div align="center">
<sub>🐦‍⬛ 흰 눈은 먼저 알아챕니다 · WhiteEye-DL · iM Digital Banker Academy 딥러닝 프로젝트</sub>
</div>
