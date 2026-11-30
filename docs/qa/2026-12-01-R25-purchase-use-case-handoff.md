# R25 09 — 매입 Use Case 및 남은 연결 계약

Ponytail: 기존 매입 파서·원문 연결·날짜 행 builder를 재사용한다. 새 해석기·DB/운영 변경 없음.

## 이번 변경

- `application/pricing/import-purchase-file.ts`의 `preparePurchaseImport`와 `matchPurchaseImportLines`를 기존 매입 화면과 서버 흐름이 함께 사용한다. 기존 화면의 오류 문구·수동 제외·열 매핑·상이 단가 선택·저장 버튼·save-batch/restore-batch는 유지한다.
- 서버 `importPurchaseFile(repository, input)`는 공용 입구에서 검증된 구매 시트만 받는다. 기존 `suggestPurchaseMapping` → `parsePurchaseLines` → 원문 별칭/상품 연결 → `purchaseLineKey` 및 날짜별 행 구성 순서다. 최신 가격은 저장하지 않고 `candidates`로 반환한다. 연결 미완료·반품은 행 번호를 따로 반환하고 신규 상품을 자동 생성하지 않는다.
- 이력 writer는 주입 포트뿐이며 **실제 DB adapter·API·봇 호출을 연결하지 않았다**. 새 기능의 운영 진입점은 없다. UI는 기존 프리뷰·연결 규칙 추출만 사용한다.
- 합성 구매 8열·2일 fixture로 원문 0.7 수량/단가·별칭 연결·최신 후보·상이 단가 보류·미래일·반품·잘못된 날짜·판매 종류 거부·재시도 고정 UUID를 검증한다. 실제 엑셀·거래처·단가는 저장소/Actions 로그/artifact에 넣지 않는다.

## 07 공용 입구 선행

1. R1의 `domains/erp-import/erp-file-kind.ts`는 07 소유다. 작성 중인 `erpFileKind(sheetNames)`를 읽기로 확인했으며 판별 함수를 복제하지 않았다. 07 PR이 공개되면 그대로 의존해 화면에서 판매 시트 거부·미확인 종류 선택을 연결한다. 현재 화면의 판별 변경은 아직 포함하지 않는다.
2. `importPurchaseFile` 입력은 검증된 companyId·kind=purchase·시트 행렬·receiptDate·today·fileName·actor·고정 runId(UUID)다. 공용 입구가 인증/회사/역할/기능 OFF+대표 회사 제한을 먼저 확인해야 한다. 외부 요청의 companyId를 그대로 신뢰하지 않는다.
3. 같은 파일 재시도는 **쓰기 전에 정해진 같은 UUID**를 사용해야 한다. 작성 중인 07 입구는 runPurchase 뒤 record가 실행 ID를 반환하는 형태여서 예약 ID 또는 안정적인 batch ID 계약이 필요하다. 매번 새 UUID 생성은 금지한다.
4. 반환 `{batchId, receiptCount, candidates, reviewRows, returnRows, skippedCount}`를 실행 기록의 행 수/검토 수/후보 JSON으로 매핑한다. 후보는 productId·supplierProductId·expectedCost·expectedSupplierCost·cost·priceDate·sourceRows·reviewReason만 포함한다. 원문·연락처를 후보에 복제하지 않는다. 실제 후보는 공개 GitHub 출력으로 내보내지 않는다.
5. 대기 묶음 목록·상세·처리 완료/중복 반영 방지의 API/실행 기록 계약을 받은 뒤 상단 보기/반영 카드를 연결한다. 가짜 운영 후보나 미확정 테이블/API를 구현하지 않는다.

## 확인된 저장/반영 선행 — 우회 금지

- 기존 `lib/pricing/purchase-cost-date.ts` → `save_purchase_cost_date_batch_v2`는 전부 priceHeld여도 함수 끝에서 `pricing_p0_command(recalculate)`를 호출한다(`docs/sql-drafts/20261107-purchase-cost-date-v2.sql`). 따라서 이력만 저장하는 포트의 adapter로 바로 사용하면 안 된다. 결과를 받은 뒤 재계산 여부만 검사하는 것은 사전 보호가 아니다.
- `purchase_cost_date_batch_replace_v2` 트리거는 같은 날짜의 다른 업로드 이력을 무효화한다(`docs/sql-drafts/2026-11-17-purchase-date-replace.sql`). 연결 미완료/반품을 뺀 부분 파일을 통째 날짜 교체로 저장하면 기존 유효 이력이 줄어들 수 있다.
- 기존 receipts의 `(company_id, 날짜|매입처|purchaseLineKey)` upsert 규칙은 재사용 가능하지만 POST는 빈 상품 필드/과세 채우기 부수효과도 포함한다. 봇 경로는 해당 부수효과를 제외하고 승인된 이력 전용 저장 계약이 필요하다. 이 PR은 기존 API/SQL을 바꾸지 않는다.
- `app/api/price-sheets/costs/route.ts`는 날짜별 저장 회사의 save-batch와 restore-batch를 모두 409로 거부한다. R6의 대기 후보를 기존 save-batch로 반영하려면 이 제한과 가격 적용일 보호·되돌리기의 서버 계약을 먼저 맞춰야 한다. 새로 가격을 쓰는 우회 경로를 만들지 않았다.
- 따라서 이번 Draft만으로 **R25 전체 완료/봇 이력 저장·대기 카드 반영 완료가 아니다**. 이력 전용 writer, 07 판별/실행/조회, save-batch 날짜 보호 계약이 남았다. 운영 SQL/가격/플래그/배포 변경 없음, 병합은 관제탑만 한다.

## 검사

로컬 npm/tsc/lint/build/test를 실행하지 않는 기존 지시에 따라 원격 CI에서 unit/lint/build·기존 매입 E2E(PC/390)를 확인한다. 결과와 최신 head는 PR에 기록한다. 실제 DB 쓰기나 실제 파일 검증은 수행하지 않는다.
