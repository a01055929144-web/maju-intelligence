# 2026-12-26 연락 거부 RPC 운영 적용 기록

- 파일: `docs/sql-drafts/lead-do-not-contact-rpc.sql` (sha256 `d54c7d609160462a18ce44a402153e8512d66b963ba9be3af91512917324bb8d`)
- 되돌리기: `docs/sql-drafts/lead-do-not-contact-rpc.down.sql` (#2285) — 함수 5개만 지움, 되돌리면 env `LEAD_DNC_WRITE_ENABLED=false`
- 승인: 대표 2026-12-26 18:32 KST "fcmdvveqmcgtioelzqun 운영 DB에 lead-do-not-contact-rpc.sql 적용 승인"
- 적용: 관제탑(Claude Code) 18:3x KST, 한 트랜잭션 · `lock_timeout 5s` · 같은 트랜잭션에 `admin_audit_logs`(action `db_migration_applied`) 1건
- 사전 확인: 표 `company_do_not_contact`·`lead_contact_field_sources`·`sales_outreach_policy_acknowledgements` 존재, 부분 유일 색인 `company_do_not_contact_active_key` 존재, 참조 열 모두 존재. 로컬 PG16 테스트 통과(올리기 → 테스트 → 내리기 0 → 다시 5)

## 읽기 검증
| 항목 | 결과 |
|---|---|
| 함수 5개(normalize_dnc_value, mask_dnc_value, register/release/list) | 5 |
| 감사 기록 | 1 |
| `normalize_dnc_value('sms','10-1234-5678')` | 01012345678 |
| `mask_dnc_value('sms','01012345678')` | 010-****-5678 |
| 대표 회사 리드 1건 조회 RPC | 0행(등록 없음) |
| anon 실행 권한 | 없음 |

## 뒤따른 조치
- Vercel env `LEAD_DNC_WRITE_ENABLED=true`(production, 전 회사 공통) → 배포 `dpl_6bXPRrAP9UpEtAxokJJwQfqpK1q6`
