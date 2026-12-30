# R14 — 총괄방 2개 (운영 · ERP) 병렬 운영 (2026-12-30 대표 결정)

대표 12/30 12:38: "총괄 방 2개로 나눠서 현재 운영하는 것과 ERP 개발하는 것을 병렬로 작업".
이 문서가 R14부터 Codex 총괄방 운영 기준이다. 나머지 규칙(Ponytail · 디자인 고정 · AGENTS.md · DB 승인)은 그대로다.

## 1. 두 총괄방

| | **운영 총괄방 (OPS)** | **ERP 총괄방 (ERP)** |
|---|---|---|
| 목표 | 지금 쓰는 고객사(중앙식자재 등)가 막힘 없이 쓰게 한다 | 상품·매입·매출·재고·원장·정산을 제품 수준으로 만든다 |
| 작업방 | 01 · 02 · 03 · 05 · 06 · 07 · 08 | 04 · 09 · 10(신설) · 11(신설) |
| 작업 ID · 브랜치 | `OPS-<번호>` · `codex/ops-<번호>-<요약>` | `ERP-<번호>` · `codex/erp-<번호>-<요약>` |
| PR 제목 | `[OPS-xx] …` | `[ERP-xx] …` |
| 현황판 | `docs/dispatch/board/2026-12-30-R14-ops.md` | `docs/dispatch/board/2026-12-30-R14-erp.md` |
| 운영 배포 | **담당** (아래 4절) | 하지 않음. 병합 후 OPS 현황판 "배포 요청"에 SHA 한 줄 |
| 새 기능 | 고객 막힘·버그·모바일 화면 | 기능 플래그 기본 OFF + 대표 회사 allowlist |

10·11 작업방이 아직 없으면 ERP 총괄방은 04·09만으로 시작한다.

## 2. 파일 소유 (겹치면 병합하지 않는다)

**ERP 소유**
- `domains/pricing/**`, `domains/product/**`, `application/pricing/**`, `lib/pricing/**`
- `components/purchase-cost-workspace.tsx`, `components/product-catalog*`, `components/business-document*`, `components/inventory*`, `components/partner-ledger*`
- 상품·매입·전표·재고·원장 화면 경로와 그 API(`app/api/pricing/**`, `app/api/purchase*/**`, `app/api/erp/**`, `app/api/business-documents/**`, `app/api/inventory/**`)
- MAJU 관리자 › 회사 상세의 "사용 전 데이터 초기화"(새 경로)
- 매입·상품 시험(`tests/purchase-*`, `tests/customer-file-shapes.test.ts`, `tests/e2e/purchase-*`, `tests/integration/stage-a.spec.ts`)

**OPS 소유**: 위를 뺀 나머지 화면·API(리드·지도·영업·배송·매장 주문·모바일·관리자 운영).

**관제탑(Claude Code)만**: `lib/store.ts`, `components/sales-route-map-workspace.tsx`, `components/permit-leads-view.tsx`, 메뉴(`lib/customer-navigation.ts`), `AGENTS.md`, `package.json`·lockfile·`.github/**`, `docs/backend/*`, 운영 DB 적용.
- 다른 쪽 소유 파일을 고쳐야 하면 고치지 말고 자기 현황판 "요청"에 적는다. 상대 총괄방이 다음 작업으로 받는다.
- 매장 주문 화면(OPS)에 ERP 값(단가·재고·과세)을 보여야 하면 ERP가 `domains/`·`application/` 함수를 먼저 내고, OPS는 import만 한다.

## 3. 작업 흐름

```
대표 → 총괄방(OPS / ERP) → 자기 작업방에만 배정 → PR(base main) → CI 초록 → 관제탑 점검·병합
```
- 한 작업방에 동시에 2개를 주지 않는다. 지시서에 없는 일은 만들지 않고 현황판 "후속"에 적는다.
- 매입 PR(ERP)은 병합 전 관제탑이 실제 고객 파일 시뮬레이션을 돌린다. 결과가 나빠지면 병합하지 않는다.
- DB 변경: `docs/sql-drafts/` 초안 + down + PG17 시험까지만. 적용은 대표 승인 문구 → 관제탑. 승인 요청은 두 총괄방 합쳐 한 번에 1건.
- 공용 체크리스트 `docs/work-orders/CHECKLIST.md`: OPS 절은 OPS 00만, ERP 절은 ERP 총괄만 고친다(같은 PR에서 두 절을 고치지 않는다).

## 4. 배포 (OPS 총괄방 담당)

- 병합된 코드 SHA를 모아 한 번에 배포한다. 장애 수정만 단독.
- ERP 병합분은 OPS 현황판 "배포 요청"에 SHA가 적힌 뒤 다음 배포에 함께 나간다. ERP 기능은 플래그 OFF라 배포해도 고객 화면이 바뀌지 않아야 한다.
- 배포 후 스모크: `/login` `/dashboard` `/leads` `/revenue/pricing/*` `/revenue/products` `/store` + ERP가 요청한 경로.
- 06:00–07:30 KST 운영 데이터 변경 금지는 그대로.

## 5. R14 첫 대기열

### OPS
| ID | 방 | 일 | 상태 |
|---|---|---|---|
| OPS-01 | 01·02·03·06·07·08 | 열린 초안 #2618~#2623 마무리 → 준비 완료 | 진행 |
| OPS-02 | 05 | 거래처 같은 사업자번호 허용(종사업자번호·계산서 분리·층별/홀·주방 배송). "사업자번호만 같음"은 중복 아님 — 사업자번호+종사업자번호+배송지까지 같을 때만 후보. 시험 추가 | 대기 |
| OPS-03 | 03·05·06·07 | 모바일 Stitch 남은 화면(`docs/design/stitch/mobile-24/CHECKLIST.md` 순서) | 대기 |
| OPS-04 | 00 | #2627·#2629 하나로 정리, CHECKLIST OPS 절 갱신, 고객 체크리스트에 "물품정보 재업로드(과세구분) → 매입 재업로드" 순서 | 대기 |
| OPS-05 | 08 | 중앙식자재 첫 주문 준비(단가표 → 매장 링크 → 첫 주문) 막힘 점검 | 대기 |

### ERP
| ID | 방 | 일 | 상태 |
|---|---|---|---|
| ERP-01 | 04 | 사용 전 데이터 초기화 ① 매입 업로드(배치·영수 줄·원가 이력·재계산 기록 삭제, 현재 매입가 0/null 복귀) | 대기 · SQL 초안 |
| ERP-02 | 04 | 사용 전 데이터 초기화 ② 상품 마스터(상품·매입처 연결·단위 환산·사진 연결). ERP-01 뒤 | 대기 · SQL 초안 |
| ERP-03 | 10 | #2625 최저가 자동 선택과 직접 확인 구분 마무리 | 진행 |
| ERP-04 | 10 | #2616 회사별 매입 열 연결 저장 마무리 | 진행 |
| ERP-05 | 09 | e2e: 세액 전부 0 매입 파일 + 과세구분 있는 마스터 → 영수 줄 과세/면세가 마스터대로(합성, 390·1440) | 대기 |
| ERP-06 | 11 | 매입 업로드 유연화: 머리글 별칭·숫자·날짜 정규화(공통 규칙, 회사별 분기 금지) | 대기 |
| ERP-07 | — | 백로그(대표 결정 후): 매장 월 매입 정산 BL-1, 고객사 재고 → 매장 주문 BL-2, 거래명세서 기간 일괄 다운로드 | 결정 대기 |

ERP-01·02 공통 안전장치:
- MAJU 내부 관리자만(`requireAdminSession` + 내부 운영 권한). 고객사 화면에는 없다.
- 실행 전 대상 건수 미리보기, 회사 이름을 직접 입력해야 버튼이 켜진다.
- 주문·발행 단가표·매장 연결·거래명세서가 1건이라도 있으면 막고 이유를 보여 준다("사용 전"에만).
- 한 RPC 트랜잭션(security definer, service_role만 실행, lock_timeout). 지운 행은 백업 테이블에 7일 보관 + 되돌리기 RPC.
- `admin_audit_logs` action `company_data_reset`(대상·건수·실행자)을 같은 트랜잭션에 기록.
- 기능 플래그 기본 OFF + 대표 회사 allowlist, 06:00–07:30 실행 차단.
- 시험(PG17): 다른 회사 데이터 영향 0건, 주문 있으면 차단, 되돌리기 후 건수 복원.

## 6. 매입 규칙 (ERP가 지킬 것, 12/30 기준)
- 마스터에 연결된 줄은 파일에 단위가 없으면 마스터 단위를 쓴다(`blankUnitIsEach`). 다른 단위가 적혀 있을 때만 확인.
- 과세 구분은 연결된 마스터가 먼저(`withMasterTaxType`). 세액이 파일 전체에서 0뿐이면 면세 근거가 아니다.
- 업로드는 파일 전체를 거절하지 않는다(AGENTS.md 0-0-6). 너무 큰 날짜만 보류.
- 같은 날 여러 단가는 0원을 뺀 최저가를 미리 고르고 최종 선택은 고객사.
