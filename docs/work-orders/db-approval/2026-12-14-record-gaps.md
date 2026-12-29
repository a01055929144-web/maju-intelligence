# 운영 적용됐는데 승인 기록 파일이 없던 2건 — 기록 보완 (2026-12-14)

관제탑 읽기 확인(운영 `supabase_migrations.schema_migrations`). 승인 문구 원문은 이 저장소에서 찾지 못함 → **대표 확인 필요**(맞으면 이 파일에 승인 문구·시각만 덧붙임).

| 적용 기록(version · name) | 원본 | 적용 시각(KST) | PR | 승인 근거 |
| --- | --- | --- | --- | --- |
| `20261205042638 store_fixed_order_board` | `docs/sql-drafts/20261204-store-fixed-order-board.sql` | 12/5 13:26 | #1896(병합 12/5) | 기록 없음 — 대표 확인 필요 |
| `20261213135523 customer_fixed_items` | `docs/sql-drafts/20261213-customer-fixed-items.sql` | 12/13 22:55 | #2074(병합 12/14) | PR 본문 "운영 DB 적용됨 (2026-12-13, 대표 승인)" — 승인 문구 원문 없음 |

현재 운영 상태(읽기): `save_store_fixed_order_board_v1`, `save_customer_fixed_items_v1` 있음, `store_product_preferences.default_quantity` 있음.
앞으로: 적용한 쪽이 같은 날 이 폴더에 `<날짜>-<이름>-applied.md`(승인 문구·시각·sha·검증)를 남긴다.
