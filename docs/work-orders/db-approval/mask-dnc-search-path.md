# 운영 DB 적용 기록 — mask_dnc_value search_path 고정

- 승인: 대표 2026-12-30 13:44 KST `fcmdvveqmcgtioelzqun 운영 DB에 20261230-mask-dnc-search-path.sql 적용 승인`
- 적용: 2026-12-30 13:5x KST, 관제탑(Claude Code), 단일 트랜잭션(lock_timeout 3s)
- 파일: `docs/sql-drafts/20261230-mask-dnc-search-path.sql` · down `20261230-mask-dnc-search-path.down.sql`
- 내용: `alter function public.mask_dnc_value(text, text) set search_path = pg_catalog, public` + `admin_audit_logs` 같은 트랜잭션 기록. 함수 본문 변화 없음.
- 1차 시도: `admin_audit_logs.target_id`가 uuid라 감사 기록 insert가 실패 → 트랜잭션 전체 롤백(함수 설정 변화 없음 확인). 감사 기록의 `target_id`를 null로, 함수 이름을 metadata로 옮겨 같은 변경을 다시 적용.
- 읽기 검증: `proconfig = search_path=pg_catalog, public` · 마스킹 결과 동일(합성 값 sms `010-****-0000`, email `a***@test.invalid`, 짧은 값 `***`) · 감사 기록 1건.
- 사유: Supabase 보안 점검 WARN "Function Search Path Mutable".
