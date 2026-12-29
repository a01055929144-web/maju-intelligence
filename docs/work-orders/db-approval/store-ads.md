# 운영 DB 적용 기록 — 20261229-cx-r3-store-ads.sql

- 승인 문구: `fcmdvveqmcgtioelzqun 운영 DB에 20261229-cx-r3-store-ads.sql 적용 승인` (2026-12-29 08:16 KST, 대표)
- PR: #2450(설계) · #2473(보강·PG17 CI) · 초안 sha256 앞 16자 8f506c7ec68cc63a
- 적용: 2026-12-29 08:1x KST, 단일 트랜잭션(lock_timeout 3s, statement_timeout 60s) + 같은 트랜잭션에 admin_audit_logs `db_migration_applied`
- 내용: 빈 표 3개 `ad_region_groups`(지역 묶음) · `ad_store_benefits`(제휴 혜택, 승인 전 켜기 불가) · `ad_store_events`(노출·누름·상담, 상담은 매장당 1건) + 집계 색인. 기존 데이터 변화 없음
- 읽기 검증: 3표 RLS true · anon/authenticated SELECT false · 색인 1/1/3 · 감사 로그 1건
- 되돌리기: docs/sql-drafts/20261229-cx-r3-store-ads.down.sql (표에 데이터가 있으면 거부)
- 범위: 돈(상담 건당 과금). 기능 스위치 STORE_ADS_COMPANY_IDS 기본 OFF — 켜기는 대표 승인 후
