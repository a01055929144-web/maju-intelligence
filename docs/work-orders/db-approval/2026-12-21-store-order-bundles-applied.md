# 2026-12-21 운영 DB 적용 기록 — 매장 "내 묶음"·위치 편집

- 프로젝트: `fcmdvveqmcgtioelzqun` (운영)
- 승인: 대표 2026-12-21 11:19 KST — `fcmdvveqmcgtioelzqun 운영 DB에 20261221-store-order-bundles.sql 적용 승인`
- 적용: 2026-12-21 11:24 KST(감사 기록 02:24:44 UTC), 관제탑(Claude Code). 운영 기록 이름 `store_order_bundles_approved_20261221`
  - 첫 시도(11:2x)는 Supabase 확인 질문에 답이 없어 취소됐다. 바로 읽어 보니 표·함수·감사 기록 모두 없었다(부분 적용 없음). 대표 "다시" 뒤 재시도해 적용됐다.
- 근거: 스티치 시안 `docs/design/stitch/store-order-v2`(#2202) 중 "내 묶음"과 "위치 편집"

## 무엇을 만드나
| 이름 | 종류 | 내용 |
| --- | --- | --- |
| `store_order_bundles` | 새 표 | 매장별 묶음(이름 1~30자, 순서 0~99). 매장이 지워지면 함께 지워짐 |
| `store_order_bundle_items` | 새 표 | 묶음 안 품목과 순서(0~199). 한 품목이 여러 묶음에 들어갈 수 있음. 품목이 지워지면 함께 지워짐 |
| `save_store_order_bundles_v1(company, customer, bundles jsonb)` | 새 함수 | 한 매장의 묶음 전체를 한 번에 바꿈. 위치 편집 [완료]가 이 호출 한 번이다 |

- 기존 표·함수는 바꾸지 않는다. 새로 만들기만 한다.
- 권한은 서버(service_role)만 갖는다. RLS를 켜고 정책은 두지 않으며, anon/authenticated 권한은 없다. `store_product_preferences`와 같은 방식이다.
- 함수는 다른 회사 매장, 쉬는 품목, 다른 회사 품목, 이름 중복, 같은 품목 두 번, 묶음 21개 이상을 거절한다.
- 같은 매장 줄을 `for update`로 잠근다. 고정 주문판·즐겨찾기 저장과 같은 잠금이다.

## 파일
| 파일 | sha256 |
| --- | --- |
| `docs/sql-drafts/20261221-store-order-bundles.sql` | `c5bd606f577d13333b51d369f8938130c0063094aad2514a3ec1faa4d2781846` |
| `docs/sql-drafts/20261221-store-order-bundles.down.sql` | 되돌리기. 점주가 만든 묶음이 있으면 멈춘다 |
| `tests/sql/store-order-bundles.pg17.test.sql` | PG17 시험 |

PG17 시험 항목:
- 두 번 적용
- 저장·순서·전체 교체·비우기
- 거절 9가지 + 다른 회사 + 21개
- 품목·매장 연쇄 삭제
- 권한
- down 가드와 down

CI 워크플로는 `store-order-bundles-pg17.yml`이다.

## 적용 뒤 읽기 확인 (모두 기대값)
- `store_order_bundles`·`store_order_bundle_items`: RLS 켬, 정책 0, anon/authenticated select 권한 없음.
- `save_store_order_bundles_v1`: anon·authenticated 실행 불가, service_role 실행 가능.
- 행 0 / 0. 감사 기록(`admin_audit_logs`, `db_migration_applied`) 1건.

## 적용 방식
1. 승인 파일과 sha256을 대조한다.
2. 미적용(`to_regclass('public.store_order_bundles') is null`)을 확인한다.
3. 원본 SQL과 감사 기록 1줄을 같은 단일 트랜잭션에서 적용한다(`lock_timeout` 5s).
4. 읽기로 확인한다: 표 2개·함수 1개, RLS 켬, anon/authenticated 권한 없음, 행 0.
5. 이 파일 이름을 `…-applied.md`로 바꿔 기록한다.

06:00~07:30 KST에는 적용하지 않는다.


## 화면 (적용과 별개, 플래그 뒤)
- 새 플래그 `STORE_ORDER_BUNDLES`: 기본 OFF, 대표 회사만.
- 매장 주문 화면 맨 위에 [카테고리 | 내 묶음] 탭을 두고, 내 묶음 안에서 격자형·표형·주문판을 그대로 쓴다.
- [＋ 묶음 만들기]와 [위치 편집]을 둔다. 위치 편집에서는 끌어서 옮기기와 ↑↓ 버튼, 구역 이름 바꾸기·삭제를 하고 [완료]로 저장한다.
- 레시피(배수·재료 조정)는 표가 따로 필요해서 다음 단계로 미룬다.
