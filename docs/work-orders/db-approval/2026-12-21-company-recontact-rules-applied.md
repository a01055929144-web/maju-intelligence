# 2026-12-21 운영 DB 적용 기록 — 회사 재연락 규칙 (CX-S2)

- 프로젝트: `fcmdvveqmcgtioelzqun` (운영)
- 승인: 대표 2026-12-21 18:06 KST — `fcmdvveqmcgtioelzqun 운영 DB에 20261221-company-recontact-rules.sql 적용 승인`
- 적용: 2026-12-21 18:07 KST, 관제탑(Claude Code). 운영 기록 이름 `company_recontact_rules_approved_20261221`
- 파일: `docs/sql-drafts/20261221-company-recontact-rules.sql`, sha256 `7f29da6738444b4268e722f0c1d5874064a52a2e2d935ba68732572694e8bb92`
- 방식:
  - 적용 직전에 표가 없는 것(미적용)을 확인했다.
  - 원본 SQL 본문(begin/commit 제외)과 감사 기록 1줄을 단일 트랜잭션으로 적용했다. `lock_timeout` 5s.
- down: `docs/sql-drafts/20261221-company-recontact-rules.down.sql`. 규칙이 하나라도 있으면 멈춘다.

## 적용 뒤 읽기 확인 (모두 기대값)
- `company_recontact_rules`: RLS 켬, 정책 0, anon/authenticated select 권한 없음, service_role insert 권한 있음.
- 행 0.
- 감사 기록(`admin_audit_logs`, `db_migration_applied`) 1건.

## 다음
- 05방: 회사 설정 "영업 기준" 화면과 모바일 기록의 자동 다시 연락 날짜. 플래그 `FEATURE_COMPANY_RECONTACT_RULES_COMPANY_IDS`.
