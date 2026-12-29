# R25 09 — 매입 Use Case 및 남은 연결 계약

Ponytail: 기존 매입 파서·원문 연결·receipts builder/upsert 재사용. 새 해석기·DB/운영 변경 없음.

## 구현

- application/pricing/import-purchase-file.ts: 기존 suggestPurchaseMapping → parsePurchaseLines → 원문 별칭/상품 연결 → 날짜별 buildPurchaseReceiptRows → 이력만 upsert → 최신 가격 후보 반환. 수동 화면은 같은 preparePurchaseImport/matchPurchaseImportLines 사용. 오류 문구·수동 제외·열 매핑·상이 단가 선택·저장/복구 버튼 유지.
- domains/pricing/infrastructure/purchase-file-repository.ts: 기존 catalog 조회(auto/confirmed 연결)와 회사 범위 제외 코드를 읽고 purchase_receipt_lines upsert만 수행. 가격/매입처 원가/상품 필드 PATCH·판매가 재계산 명령 없음. purchaseCostRepository의 satisfies는 기존 list 결과 타입만 보존하며 조회/저장 본문은 불변.
- 이력은 (company_id, 날짜|매입처|purchaseLineKey) 기존 규칙으로 날짜별 구성. 부분 전송 실패도 같은 키 upsert로 재시도 가능. 별도 실행 UUID·신규 테이블/SQL 불필요. 원문 0.7 수량·단가를 재계산하지 않음. 연결 미완료·반품은 별도 반환하고 신규 상품 자동 생성 없음.
- 후보: productId/supplierProductId/expectedCost/expectedSupplierCost/cost/priceDate/sourceRows/reviewReason. 상이 단가는 cost=null로 임의 선택하지 않고 미래일·단위 환산·0원은 검토 사유 포함. 후보 반환만으로 현재가·판매가·게시본 변경 없음.
- 공용 입구/봇/API 호출은 아직 미연결. 운영 진입점 없음. 운영 DB·키·플래그·배포 변경 없음, 병합은 관제탑만.

## 07 공용 입구 선행

1. R1 domains/erp-import/erp-file-kind.ts는 07 소유. 작성 중 erpFileKind(sheetNames)를 읽기로 확인했고 복제하지 않음. 07 PR 공개 후 그대로 의존해 화면 판매 시트 거부·미확인 종류 선택 연결. 현재 화면 판별 변경 미포함.
2. importPurchaseFile(purchaseFileRepository, input) 입력: 검증된 companyId·kind=purchase·행렬·receiptDate·today·fileName·actor. 07 입구가 인증/회사/역할/기능 OFF+대표 회사 제한을 먼저 확인. 외부 companyId를 그대로 신뢰하지 않음. 종류 판별 뒤 선택된 구매 시트 한 개 전달.
3. 반환 receiptCount/targetDates/candidates/reviewRows/returnRows/skippedCount를 07 ErpIngestResult의 rowCount/reviewCount/targetDates/purchaseCandidates로 매핑. 기존 receipts 키 upsert이므로 최초 설계 runId 선행 제거. 07 실행 이력의 파일 해시 멱등은 별도 유지.
4. 실행 이력 후보 JSON 저장 및 관리자 대기 묶음 목록/상세/처리 상태 계약을 받은 뒤 상단 보기/반영 카드 연결. 가짜 운영 후보·미확정 테이블/API 구현 없음.

## 사용하지 않는 경로와 남은 반영 계약

- save_purchase_cost_date_batch_v2는 전부 priceHeld여도 끝에서 pricing_p0_command(recalculate) 호출. purchase_cost_date_batch_replace_v2는 같은 날짜의 이전 업로드 무효화. 봇 이력 전용 경로에서 둘 다 호출하지 않음. 기존 receipts builder/upsert만 재사용해 불필요한 SQL 수정/UUID 계약을 피함.
- 기존 receipts POST의 빈 상품 필드/과세 채우기도 호출하지 않음. 설치된 기존 receipt DB 트리거는 운영 ON 전 검토 대상이며 mock 시험이 운영 트리거 검증을 대신하지 않음.
- app/api/price-sheets/costs/route.ts는 날짜별 저장 회사의 save-batch/restore-batch를 409로 거부. R6 대기 후보 반영은 가격 적용일 보호·되돌리기를 포함한 서버 계약을 먼저 맞춰야 함. 우회 저장 경로 없음.
- R25 전체 완료/대기 카드 반영 완료가 아님. 남은 것은 07 판별/입구/조회와 날짜별 회사 save-batch 계약. 선행 확정 전 Draft 유지.

## 검사·공개 저장소 경계

합성 구매 8열·2일 fixture와 writer mock으로 원문 수량/단가·별칭·최신 후보·상이 단가·미래일·반품·날짜 오류·판매 종류 거부·회사 격리·부분 저장 재시도·receipt upsert 외 쓰기 0 확인. 실제 엑셀·거래처·단가·자격정보를 저장소/Actions 로그/artifact에 넣지 않음.

로컬 npm/tsc/lint/build/test 미실행(기존 지시). 원격 CI의 unit/lint/build·기존 매입 E2E(PC/390) 결과와 최신 head를 PR에 기록. 실제 DB 쓰기·실제 파일 검증 미실시.
