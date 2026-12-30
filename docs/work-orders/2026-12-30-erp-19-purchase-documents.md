# ERP-19 매입 업로드 → 매입 전표(입고) 자동 생성 — Node 호출 설계 메모 (2026-12-30)

DB 초안: `docs/sql-drafts/20261230-erp-19-purchase-receipt-documents.sql` (+ `.down.sql`, `.pg17.test.sql`).
이 메모는 **다음 PR(Node 호출부)** 이 따를 내용이다. 이번 PR에는 Node 코드가 없다.

## RPC 계약

`post_purchase_receipt_documents(p_company uuid, p_from date, p_to date, p_actor_name text) → jsonb`

- service_role 전용(anon/authenticated 실행 불가). 서버 라우트에서 service 키로만 부른다.
- 한 번에 최대 7일. 회사 단위 advisory lock으로 같은 회사 동시 호출은 줄 선다.
- 같은 기간을 다시 부르면 이전 자동 전표(`source_type='upload'`, `source_key like 'purchase-receipt:%'`)를 취소하고 새로 만든다(멱등: 재고·원장 두 번 잡히지 않음).
- 세금계산서 잠금/초안 포함, 결제 배분 연결, 확정 반품이 있는 (입고일, 매입처) 묶음은 건드리지 않고 `skipped.locked`로 돌려준다.
- 반환: `documents_created`, `documents_cancelled`, `drafts_deleted`, `lines_posted`, `inventory_pending_lines`(전표는 됐지만 단위 환산이 없어 재고에 안 잡힌 줄), `skipped{unmapped_supplier, tax_unknown, locked, no_match, zero_amount}`, `samples`(사유별 최대 10개 날짜·매입처).

## Node 호출 순서

1. 기능 플래그 `PURCHASE_DOCUMENTS_COMPANY_IDS`(쉼표 구분 회사 id, **기본 비어 있음 = OFF**). 목록에 없는 회사는 호출하지 않는다.
2. 매입 업로드 배치 저장(`purchase_cost_date_batches_v2` + `purchase_receipt_lines`)이 **성공한 뒤** 호출한다. 업로드 저장과 같은 요청에서 부르되, 실패해도 업로드 저장은 되돌리지 않는다(전표는 나중에 다시 반영 가능). 실패는 화면에 "전표 반영 실패 — 다시 반영" 으로 보여 준다.
3. 배치가 덮는 입고일을 정렬해 **3일씩** 나눠 차례로 부른다(authenticator statement_timeout 8초. 합성 측정: 3일 × 900줄 × 30매입처 = 1.2~1.9초, 재반영 포함). 한 묶음이 타임아웃이면 그 3일을 1일씩 다시 나눠 재시도한다.
4. 결과 jsonb를 합쳐 업로드 결과 화면에 보여 준다: "매입 전표 N건 확정 · 재고 반영 M줄 · 확인 필요(매입처 미등록 a, 과세 불명 b, 매입처 상품 연결 없음 c, 세금계산서 잠금 d)". 샘플로 바로 고칠 곳을 링크(매입처 관리, 상품 마스터 과세 구분).
5. 업로드 배치 삭제/무효화(줄 `invalidated_at` 설정) 후에도 같은 기간으로 다시 불러 전표를 맞춘다(그 기간 줄이 0건이면 이전 자동 전표는 취소만 된다).

## 기존 배치 되채우기(backfill)

- 플래그를 켠 회사에 한해, 관리자 화면 버튼 또는 일회성 스크립트로 `purchase_receipt_lines`(source=upload) 최소~최대 입고일을 3일씩 돌며 같은 RPC를 부른다. 재실행 안전(멱등).
- 2026-12-30 운영 읽기 기준: 업로드 줄 12,885행(2개 회사, 87일), 범위 안 12,409행, 매입처 이름 미매핑 727행(매입처 이름 빈칸 745행 포함), 과세 불명 1행, 2,205묶음 → 약 2,200건 전표.
- 단위: 업로드 단위가 마스터 판매단위와 다른 줄 2,082행, `product_unit_conversions` 0행 → 이 줄들은 전표·원장에는 잡히지만 재고에는 `no_conversion`으로 빠진다(`inventory_pending_lines`). 되채우기 전에 단위 환산을 먼저 등록하는 것이 좋다.

## 주의

- 재반영마다 새 전표번호를 쓴다(취소 전표도 번호를 가진 채 남는다). `source_key`는 `purchase-receipt:<입고일>:<매입처id>:r<회차>:p<분할>`.
- 원장 역분개 날짜는 `cancel_business_document` 규칙대로 **취소한 날(서울)** 이다. 매입처 원장 화면에서 지난달 업로드를 재반영하면 이번 달에 역분개가 찍힌다.
- 단가는 전표 줄이 정수(bigint)라 업로드 단가를 반올림한다(운영 소수 단가 176행).
- 자동 전표는 E2 트리거가 원가 줄·매입가를 다시 쓰지 않는다(가드). 매입가는 지금처럼 업로드 저장이 정한다.
