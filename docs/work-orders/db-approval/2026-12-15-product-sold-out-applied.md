# 2026-12-15 운영 DB 적용 기록 — 상품 품절 표시

- 프로젝트: `fcmdvveqmcgtioelzqun` (운영)
- 승인: 대표 2026-12-15 10:04 KST — `fcmdvveqmcgtioelzqun 운영 DB에 20261215-product-sold-out.sql 적용 승인`
- 적용자: 관제탑(Claude Code)

| 파일 | sha256 | 운영 기록 이름 | 감사 기록(UTC) |
| --- | --- | --- | --- |
| `docs/sql-drafts/20261215-product-sold-out.sql` | `854398985f52…a4de52` | `product_sold_out_approved_20261215` | 2026-12-15 01:04:47 |

## 방식
- 승인 파일과 sha256 대조 → 원본 SQL + 같은 트랜잭션 안 감사 기록 1줄 → `lock_timeout 3s` 단일 트랜잭션.
- 적용 직전 미적용(칸 없음) 확인.

## 적용 뒤 읽기 확인 (모두 기대값)
- `product_catalog.sold_out_at` timestamptz, null 허용.
- 품절 상품 0 / 전체 907 — 판매 중인 상품은 바뀌지 않음.
- 감사 기록 1건.

## 되돌리기
- `docs/sql-drafts/20261215-product-sold-out.down.sql` (품절로 표시된 상품이 있으면 멈춤 → 화면에서 판매 재개 뒤 실행).

## 기능 켜기 (대표 회사만)
- `FEATURE_PRODUCT_SOLD_OUT_COMPANY_IDS` 생성 (상품 관리 품절 칸·매장 담기 막기·주문 접수 확인).
- `FEATURE_PRODUCT_ORDER_CUTOFF_COMPANY_IDS` 생성 (상품별 주문 마감 = 선주문 설정 칸, 대표가 직접 써 보기로 함).
- `FEATURE_STORE_LINE_REQUESTS_COMPANY_IDS` · `STORE_ORDER_CUTOFF_GUIDANCE_COMPANY_IDS`: 이미 있음 → 덮어쓰지 않음(값 확인은 대표 화면 확인으로).
