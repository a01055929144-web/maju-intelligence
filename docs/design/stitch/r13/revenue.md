# R13 거래처부터 견적까지

공통(기본) · 모든 고객사에 같은 표현 원칙 적용. 회사별 기능·직무·금액 열은 현재 허용 범위를 따른다. 기준은 main `ad2b0dd3`의 [메뉴](../../../../lib/customer-navigation.ts)와 [공용 DESIGN.md](DESIGN.md)(관제 브랜치 `codex/00-r13-stitch-board-1229`). 아래 왼쪽은 현행 문구 또는 안내 요지, 오른쪽은 제안이다.

## 생성과 검수

Stitch에는 공용 지침과 아래 한 행의 생성 지시를 함께 넣는다. 한 번에 한 화면, 합성 데이터만 사용한다. 390×844는 좌우 16px 한 열, 터치 44px 이상, 하단 주 행동 48px. 1440은 기존 셸과 표의 열 순서·정렬·선택을 유지한다. 공용 Button과 lucide-react 아이콘을 쓰고 글자가 있으면 아이콘은 장식 처리한다. 아이콘만 쓰는 보조 동작은 같은 읽기 이름과 키보드 포커스를 제공한다. 저장·발행·복원은 결과를 글자로 쓴다.

## 적용 순서와 화면별 Stitch 지시

|순서·화면과 코드 근거|현행 안내 → 짧은 문구 · 아이콘|Stitch 생성 지시와 기능 보존 조건|
|---|---|---|
|1 거래처 등록 · app/page.tsx:338,361,553|기존 거래처 정보를 바꾸지 않았습니다… → 이미 등록됨 · 거래처 관리에서 확인 · Search|상호를 왼쪽에 두고 중복 후보와 제외 행 수를 붙인다. 기존 확인과 그래도 등록의 권한·확인 단계를 지킨다.|
|2 거래처 파일 /customers/import · app/customers/import/page.tsx, components/excel-mapping-preview.tsx|표준 양식 또는 기존 파일 안내 → 표준 양식 내려받기 · Download|양식과 파일 선택을 구분하고 열 연결 4개 진행률을 보인다. 상호·사업자등록번호·대표자명·배송주소 누락과 중복 연결을 표시한다. 오류 예시와 실제 행 오류를 구분한다.|
|3 매출 등록 / · app/page.tsx:978,3144|매출 업로드에서는 선택값입니다 → 선택 사항 · Info|매출 등록 유형과 연결 열, 유효 행과 제외 행을 함께 그린다. 거래처 필수 조건을 매출에 강제하지 않는다. 검수와 저장을 구별한다.|
|4 등록 이력 /customers/data · app/customers/data/page.tsx|등록 작업의 진행 상태와 재처리 대상을 확인합니다 → 등록 상태·재처리 · History|파일별 상태와 처리 건수를 한 줄로 배치한다. 실패 사유와 허용된 재처리만 상세에 남긴다.|
|5 전체 상품 /revenue/products · components/product-catalog-workspace.tsx, product-master-import-dialog.tsx|ERP 품목등록 파일로 품목코드 맞추기 → 품목코드 맞추기 · FileSpreadsheet|현재 기능 조건에서 파일과 미리보기, 후보 선택, 확인하고 저장을 순서대로 보여 준다. 숨김 신규 건수·전체 상태 안내와 매입가 불변을 유지한다.|
|6 매입처 /purchasing/suppliers · app/purchasing/suppliers/page.tsx|매입처와 원가 → 매입처 찾기 · Search|매입처명과 담당 정보를 구분하고 원가 접근 권한을 보존한다. 긴 이름은 두 줄로 표시한다.|
|7 매입가 /revenue/pricing · app/revenue/pricing/page.tsx, components/purchase-cost-workspace.tsx|엑셀과 직접 입력으로 매입가 변경 → 파일 선택 · FileSpreadsheet|직접 입력도 유지한다. 적용일·매입처·단위와 이전 가격을 나란히 두고 이력 저장과 현재가 변경 건수, 환산 보류를 구분한다. 기존 검수 기능의 켜짐·꺼짐을 각각 그린다.|
|8 매출 원장 /revenue/transactions · app/revenue/transactions/page.tsx|거래처별 매출과 품목 거래를 확인합니다 → 거래처별 매출 · History|기간과 거래처를 먼저, 품목별 수량·금액과 합계를 오른쪽에 둔다. 조회 범위와 금액 권한을 유지한다.|
|9 판매가 /revenue/pricing/catalog · components/pricing-sales-price-table.tsx|고정 가격을 풀고 마진으로 계산합니다 → 고정 해제 후 마진 적용 · Calculator|선택 수와 단위, 기존가와 적용가를 같은 행에 둔다. 고정 해제 전 대상 수와 재계산 결과를 확인시킨다.|
|10 카탈로그 연결 · components/pricing-catalog-stores.tsx, catalog-store-link-table.tsx:71,86|선택한 매장 일부가 바뀌지 않았습니다… → 일부 변경 실패 · 목록 새로고침 · RefreshCw|현재 카탈로그와 옮길 대상을 구분한다. 성공·실패 건수를 모두 남기고 실패한 매장만 다시 선택하도록 안내한다.|
|11 행사·임박 /revenue/pricing/promotions · components/pricing-promotions-workspace.tsx|가격·대상·재고는 그대로 두고 시작일과 종료일만 변경합니다 → 기간만 변경 · 가격·대상·재고 유지 · CalendarClock|선택 건수와 시작·종료일을 같이 배치한다. 전체·선택·제외 대상과 기간 오류를 보존한다.|
|12 견적서·단가표 /revenue/pricing/documents · components/pricing-documents-workspace.tsx|회사 공용 단가표는 새 품목·가격을 조회하지 않고 기존 게시 가격 그대로 연장합니다 → 기존 게시 가격으로 연장 · CalendarClock|발행본과 작성본을 구분한다. 공용 연장의 품목 유지, 만료일, 링크·인쇄 권한과 발행 확인을 남긴다.|
|13 견적 수정 /revenue/pipeline/quotes/[id] · app/revenue/pipeline/quotes/[id]/page.tsx|임시저장 견적을 이어 쓰거나 발행된 견적을 수정합니다 → 임시저장 이어 쓰기 또는 발행본 수정 · Pencil|실제 상태에 맞는 한 문구를 고른다. 수량·단위·단가·세금·합계와 저장 결과를 유지한다. 공유와 저장을 분리하고 고객용 보기에서 내부 원가를 숨긴다.|

각 행은 별도 구현 PR로 검토한다. 먼저 거래처 식별과 등록 결과, 다음은 원가·매출 비교, 마지막은 가격 변경과 외부 발행을 확인한다. 변경 전후 동일한 합성 파일·역할로 두 폭에서 비교하고 빈 목록, 긴 이름, 일부 실패, 재시도 후 선택 유지, 읽기 전용 화면을 남긴다. 금액·대상 수·발행 상태가 달라지면 해당 화면의 구현을 보류한다.
