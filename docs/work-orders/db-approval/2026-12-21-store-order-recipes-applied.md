# 2026-12-21 운영 DB 적용 기록 — 매장 "레시피"

- 프로젝트: `fcmdvveqmcgtioelzqun` (운영)
- 승인: 대표 2026-12-21 12:20 KST — `fcmdvveqmcgtioelzqun 운영 DB에 20261221-store-order-recipes.sql 적용 승인`
- 적용: 2026-12-21 12:21 KST(감사 기록 03:21:21 UTC), 관제탑(Claude Code). 운영 기록 이름 `store_order_recipes_approved_20261221`. 적용 직전 미적용(표·함수 없음) 확인.
- 근거: 스티치 시안 `docs/design/stitch/store-order-v2`(#2202)의 레시피 탭

## 무엇을 만드나
| 이름 | 종류 | 내용 |
| --- | --- | --- |
| `store_order_recipes` | 새 표 | 매장별 레시피(이름 1~30자, 분류 1~20자 선택, 순서 0~99). 매장이 지워지면 함께 지워짐 |
| `store_order_recipe_items` | 새 표 | 레시피 1배에 드는 재료와 수량(0 초과 100000 이하, 소수 셋째 자리까지)·순서. 품목이 지워지면 함께 지워짐 |
| `save_store_order_recipes_v1(company, customer, recipes jsonb)` | 새 함수 | 한 매장의 레시피 전체를 한 번에 바꿈. 레시피 30개, 레시피당 재료 1~50개 |

- 주문할 때 바꾸는 배수(0.5·1·2·3·5배)와 재료별 수량은 그 주문 장바구니에만 들어가고, 레시피 원본은 바뀌지 않는다. 화면에서 처리한다.
- 기존 표·함수는 바꾸지 않는다. 새로 만들기만 한다.
- 권한은 서버(service_role)만 갖는다. RLS를 켜고 정책은 두지 않으며, anon/authenticated 권한은 없다. 내 묶음과 같은 방식이다.

## 파일
| 파일 | sha256 |
| --- | --- |
| `docs/sql-drafts/20261221-store-order-recipes.sql` | `9209d510876600979b2ad8b72d19882a533303e235edfb4a44ec9e39a53d2b5c` |
| `docs/sql-drafts/20261221-store-order-recipes.down.sql` | 되돌리기. 레시피가 있으면 멈춘다 |
| `tests/sql/store-order-recipes.pg17.test.sql` | PG17 시험 |

PG17 시험 항목:
- 두 번 적용
- 저장·순서·분류·소수 수량
- 전체 교체·비우기
- 거절 10가지 + 다른 회사 + 31개
- 품목·매장 연쇄 삭제
- 권한
- down 가드와 down

CI 워크플로는 `store-order-recipes-pg17.yml`이다.

## 적용 뒤 읽기 확인 (모두 기대값)
- `store_order_recipes`·`store_order_recipe_items`: RLS 켬, 정책 0, anon/authenticated select 권한 없음.
- `save_store_order_recipes_v1`: anon·authenticated 실행 불가, service_role 실행 가능.
- 행 0 / 0. 감사 기록(`admin_audit_logs`, `db_migration_applied`) 1건.

## 적용 방식
- 내 묶음과 같다.
- sha256을 대조하고 미적용을 확인한 뒤, 원본 SQL과 감사 기록(`admin_audit_logs`) 1줄을 단일 트랜잭션에서 적용한다.
- 읽기로 확인하고, 이 파일을 `…-applied.md`로 바꿔 기록한다.
- 06:00~07:30 KST에는 적용하지 않는다.
