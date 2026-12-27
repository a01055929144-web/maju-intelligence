# 2026-12-21 운영 DB 적용 기록 — 리드 한국 범위 밖 좌표 정리 (리드 지도 백지)

- 프로젝트: `fcmdvveqmcgtioelzqun` (운영)
- 승인: 대표 2026-12-21 19:15 KST — `fcmdvveqmcgtioelzqun 운영 DB에 20261221-lead-invalid-coordinates.sql 적용 승인`
- 적용: 2026-12-21 19:16 KST, 관제탑(Claude Code). 운영 기록 이름 `lead_invalid_coordinates_approved_20261221`
- 파일: `docs/sql-drafts/20261221-lead-invalid-coordinates.sql`, sha256 `bba4fc4ad1907d237a52615ffab7d030b481ff58f09dfa97a1a65ce59a404f8f`
- 방식:
  - 적용 직전에 대상이 540행이고 백업 표가 없는 것을 확인했다.
  - 원본 SQL 본문(begin/commit 제외)과 감사 기록 1줄을 단일 트랜잭션으로 적용했다. `lock_timeout` 5s.
- down: `docs/sql-drafts/20261221-lead-invalid-coordinates.down.sql`. 백업에서 되돌리며, 정리 뒤 새 좌표가 들어온 행은 건드리지 않는다.

## 적용 뒤 읽기 확인
- 백업 540행. 좌표를 비운 행 540행. 한국 범위 밖 좌표가 남은 행 0.
- 백업 표: RLS 켬, anon select 권한 없음.
- 감사 기록 1건.
- 화면: 대표 계정 `/leads` → [지도], 서울 강남구 + 업종 3개 필터. 지도 중심이 위도 37.50·경도 127.06(레벨 7)이고, 지도 그림 24장과 마커가 보인다. 적용 전에는 중심이 위도 166·경도 145였고 지도 그림이 0장이었다.

## 남은 일
- 코덱스 02 CX-MAP1(지도 좌표 범위 방어), CX-MAP2(수집 시 범위 밖 좌표 저장 금지). `docs/dispatch/2026-12-21-lead-map-blank.md` 참고.
- 백업 표는 CX-MAP2가 끝나고 1주 뒤 대표 승인을 받아 지운다.
