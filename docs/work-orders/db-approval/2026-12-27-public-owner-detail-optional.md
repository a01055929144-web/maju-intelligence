# 2026-12-27 운영 DB 적용 — 20261227-public-owner-detail-optional.sql

- 승인 문구(대표, 23:50 KST): `fcmdvveqmcgtioelzqun 운영 DB에 20261227-public-owner-detail-optional.sql 적용 승인`
- 파일: `docs/sql-drafts/20261227-public-owner-detail-optional.sql` (sha256 앞 16자리 `0ce95646063ed8b1`, PR #2369)
- 원인: 공개 매장 등록에서 "상세주소 (선택)"을 비우면 `complete_public_store_owner_profile_v2`가 `public_store_profile_required`로 거절(23:37 운영 로그)
- 적용: 단일 트랜잭션, lock_timeout 3s / statement_timeout 20s, admin_audit_logs 같은 트랜잭션
- 읽기 검증: 새 본문 반영, 실행 권한 postgres·service_role 그대로, 감사 기록 1건
- 되돌리기: `docs/sql-drafts/20261227-public-owner-detail-optional.down.sql`
