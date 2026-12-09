# AGENTS.md — WhiteEye-DL_FE (React 화면) · 초안, 김성진 확인 전

**공통 지침은 [WhiteEye 공통 명세 `spec/AGENTS.md`](https://github.com/WhiteEye-DL/WhiteEye-DL.github.io/blob/docs/common-spec/spec/AGENTS.md)를 먼저 읽는다.**
이 저장소 담당 · 머지: 김성진. 아래는 이 저장소에만 해당하는 규칙이다(담당자가 자유롭게 고친다).

- 서버 응답 형식의 기준은 BE `docs/API.md`(v2.1)와 mock `docs/mock/*.json`. RAG · 보고서 화면은 공통 명세 `spec/INTERFACE_SPEC.md` §5와 `spec/examples/`의 예시 JSON을 먼저 쓴다.
- 화면에 정답 라벨 · 패턴 · 그룹 정보를 표시하지 않는다(서버도 보내지 않음).
- AI가 만든 문장은 사실 / 추론 / 출처를 구분해 보여 주고, 검증 실패 문장은 그대로 보여 주지 않는다.
- "실시간 탐지"가 아니라 "과거 거래 재생 시연"이라고 쓴다.
