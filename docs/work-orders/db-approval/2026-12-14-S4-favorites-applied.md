# S4 즐겨찾기(★) 통일 — 운영 적용 기록 (2026-12-14)

- 승인: 대표 12/14 03:13 KST — "fcmdvveqmcgtioelzqun 운영 DB에 20261214-customer-favorites.sql 적용 승인"
- 적용자: 관제탑. 승인 묶음: [2026-12-14-S4-favorites-approval-packet.md](2026-12-14-S4-favorites-approval-packet.md)
- 적용 본문 = main 원본 + 감사 1줄(`db_migration_applied`) + commit, 한 트랜잭션(lock_timeout 5s). diff로 감사 줄 외 차이 없음 확인
- 적용 직전: v1 있음, v2 없음, `store_product_preferences` 0행

| 파일 | up sha256 | migration(version · name) |
|---|---|---|
| `docs/sql-drafts/20261214-customer-favorites.sql` | `b438fdf62301a297ecedeb19446a505557a70f2520b7e99100b3f0d9b518ec4b` | `20261213181416 s4_customer_favorites_approved_20261214` |

## 적용 뒤 읽기 검증 (03:1x KST)

| 확인 | 기대 | 결과 |
|---|---|---|
| `save_customer_favorites_v2` 존재 | true | true |
| 실행 권한 anon / authenticated / service_role | false / false / true | false / false / true |
| `store_product_preferences` 행 | 0 (변화 없음) | 0 |
| 감사 기록 | 1건 | 1건 |

## 영향
- 앱(#2095)은 이제 v2를 사용: 거래처 상세 "즐겨찾기 품목(★)" 저장 → 매장 화면 ★ 켜짐, 목록에서 뺀 품목 ★ 꺼짐, 매장이 스스로 켠 ★ 유지.
- 대표 회사만 켜져 있음(`FEATURE_CUSTOMER_FIXED_ITEMS_COMPANY_IDS`). 배포 전(운영 `2d9c634`)에는 앱이 v1을 쓰므로 순서만 저장됨 → 다음 묶음 배포부터 ★ 반영.

## 되돌리기
`20261214-customer-favorites.down.sql`(함수만 삭제). 앱은 v2가 없으면 v1로 자동 대체. 이미 켜진 ★은 유지.
