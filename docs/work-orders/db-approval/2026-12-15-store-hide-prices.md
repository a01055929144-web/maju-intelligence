# DB 승인 요청 — 매장별 단가 노출/숨김 (2026-12-15)

- 대상: 운영 `fcmdvveqmcgtioelzqun`
- SQL: `docs/sql-drafts/20261215-store-hide-prices.sql` (sha256 `fbc1a3bd54380107804cee55a2e91a61c934cf0139cbc8a31ec87543617e94e8`)
- 되돌리기: `docs/sql-drafts/20261215-store-hide-prices.down.sql` (숨김을 켠 매장이 있으면 멈춤)
- 시험: `tests/sql/store-hide-prices.pg17.test.sql`
- 배경: 대표 결정 2026-12-14 22:56 "매장별로 단가 노출 비노출 토글로 기본설정에 해놓는게 더 쉬울 것 같아"

## 하는 일
| 변경 | 내용 |
| --- | --- |
| 칸 추가 | `normalized_customers.hide_prices boolean not null default false` — 기존 매장은 모두 "보임" |
| 함수 교체 | `catalog_price_visible_v1`: 카탈로그 숨김 **또는** 매장 숨김이면 숨김(권한은 그대로 service_role만) |

## 화면
판매가·카탈로그 › 매장에 카탈로그 연결 표에 "단가" 열(보임/숨김 체크) + "선택한 매장 단가 숨김/보이기". 숨긴 매장은 매장 화면(받은 문서·홈·주문·장바구니·주문 내역)에서 단가·주문 금액이 안 보임. 고객사 주문함·출고·엑셀은 그대로 금액 표시.

## 승인 문구
`fcmdvveqmcgtioelzqun 운영 DB에 20261215-store-hide-prices.sql 적용 승인`
