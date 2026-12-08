<div align="center">

# 🎨 WhiteEye-DL_FE

**의심거래 검토 대시보드 · 관계망 화면**

![기간](https://img.shields.io/badge/%EA%B8%B0%EA%B0%84-2026.12.08%20~%2012.18-0A0A0A?style=flat-square) ![역할](https://img.shields.io/badge/%EB%8B%B4%EB%8B%B9-%EC%84%9C%EB%B9%84%EC%8A%A4-FF5A4E?style=flat-square) ![branch](https://img.shields.io/badge/PR-main%20%E2%86%90%20feat%2F-6B6B6B?style=flat-square)

![Vue](https://img.shields.io/badge/Vue-4FC08D?style=flat-square&logo=vuedotjs&logoColor=white) ![Streamlit](https://img.shields.io/badge/Streamlit-FF4B4B?style=flat-square&logo=streamlit&logoColor=white) ![Cytoscape.js](https://img.shields.io/badge/Cytoscape.js-F7DF1E?style=flat-square)

[프로젝트 안내](https://whiteeye-dl.github.io/) · [조직](https://github.com/WhiteEye-DL) · [AI](https://github.com/WhiteEye-DL/WhiteEye-DL_AI) · [BE](https://github.com/WhiteEye-DL/WhiteEye-DL_BE)

</div>

---

담당자가 **심사 큐에서 거래를 고르고**, 위험점수 · 관계망 · 근거 거래를 보고 **정상 / 추가 조사 / 보류**를 판단하는 화면이에요.

> ⚠️ 점수는 **검토 우선순위용**이에요. 화면 곳곳에 「확정 판정이 아님」을 표시하고, 최종 판단은 담당자가 합니다.

## 🧭 사용 흐름

```mermaid
flowchart LR
  A["📋 S-01 심사 대기 목록<br/>위험점수 상위 K건"] --> B["🕸️ S-02 거래 상세<br/>관계망 · 근거 거래 · 이력"]
  B --> C["✅ 담당자 판단<br/>정상 · 추가 조사 · 보류"]
  C --> A
  A -.-> D["📊 S-03 모델 비교<br/>같은 K에서 찾은 수"]
```

## 🖥️ 화면

| ID | 화면 | 들어가는 기능 | 부르는 API |
|:---:|---|---|---|
| S-01 | 심사 대기 목록 | F-01 일별 상위 K건 | `GET /queue` |
| S-02 | 거래 상세 · 관계망 | F-02 상세 · F-03 근거 거래 · F-04 판단 기록 · F-06 LLM 요약 *(선택)* | `GET /transactions/{id}` · `/graph` · `POST /reviews` |
| S-03 | 모델 비교 | F-05 모델별 Recall@K | `GET /models` |

> 화면 · 기능 번호는 노션 「서비스 명세」와 같아요. 보고서 · 발표용 캡처는 S-01 ~ S-03 세 장을 남깁니다.

## 🎨 화면 톤

| | |
|---|---|
| 바탕 · 글자 | 흰 바탕 + 검정 (`#0A0A0A`) |
| 강조 | 위험 표시는 빨강 하나 (`#FF5A4E`) |
| 관계망 | Cytoscape.js — 선택 거래는 빨강, 근거 거래는 굵은 선 |

## 🧰 기술 스택

| 구분 | 후보 | 상태 |
|---|---|:---:|
| 화면 | **Vue** 또는 **Streamlit** | 첫 회의에서 결정 |
| 관계망 그리기 | Cytoscape.js | 제안 |
| 배포 | 미정 | — |

> Streamlit으로 가면 데모를 빠르게 만들 수 있고, Vue로 가면 이 저장소에서 화면을 따로 만들어 BE API를 붙여요.

## 🌿 브랜치 · PR

- 브랜치는 **`main` 하나**만 둬요. 작업 브랜치를 `main`에서 따서 **PR로** 합쳐요 (직접 push 막힘, 승인은 필요 없음).
- 브랜치는 `종류/내용`(예: `feat/evidence-highlight`) — 종류(`feat` `fix` `docs` `refactor` `design`)대로 PR 라벨이 자동으로 붙어요.
- PR 제목은 **`[종류/이름] 내용`** — 예: `[feat/seongjin] 관계망 근거 거래 강조`
- 커밋 예: `feat: S-02 관계망에 근거 거래 강조`
- 전체 규칙: [GitHub 컨벤션](https://github.com/WhiteEye-DL/.github/blob/main/CONTRIBUTING.md)

<div align="center">
<sub>🐦‍⬛ 흰 눈은 먼저 알아챕니다 · WhiteEye-DL · iM Digital Banker Academy 딥러닝 프로젝트</sub>
</div>
