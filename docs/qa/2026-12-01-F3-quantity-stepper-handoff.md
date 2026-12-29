# F3 09 — 수량 가속 / 06방 연결 요청

Ponytail: 공용 Button·표 숫자 편집기 재사용, Pointer Events와 setTimeout만 사용. 새 의존성·운영 변경 없음. 병합은 관제탑만 한다.

## 09 구현

- `QuantityStepButton`: 단일 클릭/키보드는 한 번, 400ms 뒤부터 같은 1단위 동작 반복(180ms → 5회 뒤 60ms). 수량 단위를 크게 바꾸지 않는다. `repeatEnabled` 기본 false. 해제·취소·창 blur·숨은 탭·disabled·unmount 때 중단한다. 부모의 최신 동작을 참조하므로 행사/마감/최대 수량 검사를 우회하는 별도 수량 쓰기를 만들지 않는다.
- `OrderAddLines`: 기존 입력 라벨·입력칸 수·POST 계약·재시도 멱등 키 유지. opt-in에서만 ± 버튼, 직접 소수 입력 유지, 0이면 선택 품목 제거. 요청 중 입력과 버튼 잠금. 실제 값이 바뀔 때만 멱등 키를 새로 만든다.
- 표 숫자 열 `editor.stepper?: boolean`: 기본 false. 입력 한 칸과 기존 blur/Enter/Tab/Esc 계약 유지. true인 수량 열만 같은 버튼 사용. min/max·disabled·직접 소수 입력 유지. 44px 버튼이 좁은 열에서 줄바꿈할 수 있어 이 옵션을 쓰는 표만 고정 높이 가상화를 끈다. 페이지 단위 사용을 전제로 하며 매우 큰 전체 목록의 가변 높이 가상화는 범위 밖이다.
- `GET /api/customer/order-quantity-controls`: 로그인한 변경 권한자만, 회사 범위 feature 확인, enabled 한 값만 반환, no-store, 추가 주문 DB 조회·쓰기 없음. 실패하면 선택 UI는 OFF이고 기존 직접 입력을 계속 쓴다.

## 기본 OFF / 회사 제한

`FEATURE_ORDER_QUANTITY_STEPPER_COMPANY_IDS`의 정확한 회사 일치만 허용한다. 전역 ON 변수는 읽지 않는다. 이름만 추가했고 실제 값 등록·운영 ON은 하지 않았다. 허용 범위는 대표 회사만이며 관제탑 승인 절차를 따른다.

## 06방 소유 파일 — 09 미수정 / 필요한 연결

`components/storefront-workspace.tsx`의 상품·장바구니 버튼과 표형 quantity 열은 06방 소유다. 주문 생성/핵심 함수·SQL·`order-inbox-workspace.tsx`도 수정하지 않았다.

06방 요청:

1. 기존 서명 링크/회원 검증을 끝낸 회사 범위에서 `orderQuantityStepperEnabled(verifiedCompanyId)`를 읽고, 기존 공개 응답의 기능 DTO에 boolean `quantityStepperEnabled`를 전달한다. 요청 본문의 companyId 또는 공개 환경변수로 판정하지 않는다.
2. 기존 상품·장바구니 버튼의 라벨·개수·onClick 수량 동작을 유지하면서 `QuantityStepButton`의 `onStep`에 기존 `changeQuantity(line, ±1)`을 연결하고 `repeatEnabled`에 위 boolean을 전달한다. busy·마감·행사 잔량/상한의 기존 disabled 조건을 그대로 유지한다.
3. 기존 표 quantity 열의 `editor`에 `stepper: quantityStepperEnabled`만 추가하고, 버튼 두 개와 직접 입력이 들어가도록 열 폭(예: 180px 이상)을 확인한다. 다른 숫자 열은 켜지 않는다. 현재 09는 보호 파일의 이 속성을 추가하지 않았다.
4. 같은 판매 단위 증감·0 제거·직접 소수 입력, 행사 상한·마감·busy, PC1440/390와 기존 `delivery-day.ts` 라벨/요소 수를 회귀 확인한다.

따라서 **매장 상품/장바구니/표 전체 연결은 06방 선행**이며 이 PR만으로 전체 F3 완료라고 보고하지 않는다. 09의 고객사 품목 추가는 독립적으로 연결했다. 표 opt-in의 정적 렌더/수량 규칙과 고객사 실 브라우저 상호작용을 검증하며, 06 연결 뒤 실제 매장 표의 가변 높이·가로 스크롤·행사 규칙 관통은 별도 확인이 필요하다.

## 검사 근거

로컬 npm/tsc/lint/build/test는 실행하지 않는다. 기존 원격 CI의 unit·lint·build·Stage A와 `order-inbox.spec.ts`의 합성 PC1440/390 F3 회귀 결과를 PR 본문에 기록한다. 기존 문구/테스트를 바꾸지 않고 새 회귀만 추가했다. 실기기 터치 길게 누르기·운영 주문 제출·운영 적용은 미실시다.
