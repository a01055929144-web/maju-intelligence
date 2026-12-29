# 2026-12-14 S4 즐겨찾기 통일 — 운영 DB 승인 묶음

## 무엇을 바꾸나
- 새 함수 `public.save_customer_favorites_v2(company, customer, items)` 하나만 추가 (표·칸 변경 없음).
- 고객사가 거래처 상세 "즐겨찾기 품목(★)" 탭에서 저장하면:
  - 목록 품목 → 매장 화면 ★ 켜짐(숨김도 해제), 순서·기본 수량은 기존대로 저장
  - 목록에서 뺀 품목 → ★ 꺼짐
  - 매장이 스스로 켠 ★(목록에 없던 것)은 그대로
- 내부에서 기존 `save_customer_fixed_items_v1`을 호출하므로 입력 검사·매장 행 잠금은 같음.

## 파일
- 초안: `docs/sql-drafts/20261214-customer-favorites.sql` (sha256 `b438fdf62301a297ecedeb19446a505557a70f2520b7e99100b3f0d9b518ec4b`)
- 되돌리기: `docs/sql-drafts/20261214-customer-favorites.down.sql` (함수만 삭제, 이미 켜진 ★은 유지)
- 시험: `tests/sql/customer-favorites.pg17.test.sql` (CI `customer-favorites-pg17`)

## 운영 사전 점검 (12/14 02:5x, 읽기만)
- `store_product_preferences` 0행 → 기존 데이터 영향 없음, 채워 넣기(backfill) 불필요
- `save_customer_favorites_v2` 없음

## 적용 순서
1. 초안 + `admin_audit_logs` 감사 한 줄(`db_migration_applied`)을 한 트랜잭션으로 적용 (lock_timeout 5s)
2. 확인: `to_regprocedure('public.save_customer_favorites_v2(uuid,uuid,jsonb)')` 존재, anon·authenticated 실행 불가, service_role 실행 가능
3. 앱은 v2가 생기는 즉시 v2를 사용 (없을 때는 v1로 자동 대체 — 배포 순서 무관)

## 승인 문구
`fcmdvveqmcgtioelzqun 운영 DB에 20261214-customer-favorites.sql 적용 승인`
