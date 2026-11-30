# R22 주문·배송 흐름 점검 — 2026-11-30

## 기준과 판정 범위

- 지시서: [R22 전체·CX-162](../dispatch/2026-11-30-R22-order-delivery-flows.md). 점검 기준 main `13e1e40`, CX-162 추가 지시 `90b57db5` 포함.
- 환경: 별도 작업트리, `CI_LAYOUT_FIXTURES=enabled`, PC 1440×900 / 모바일 390×900. 운영 자격증명 없는 합성 환경만 사용한다. 실제 운영 DB·설정·링크 발급·주문·배송·배포는 실행하지 않는다.
- 화면 API 대역은 **UI 계약 관찰**이다. 실제 인증·주문 RPC·코스 확정·출고·원장·재고를 통과한 종단 시험으로 간주하지 않는다. 화면 간 같은 데이터의 영속 연결은 별도 검증 항목으로 남긴다.
- 제품 코드·CX-157 전용 잠금 파일·공유 현황판은 수정하지 않는다. CX-157 운영 보류와 승인 경계도 유지한다.
- P0=실데이터 손실/권한·돈 위험의 직접 근거, P1=핵심 흐름 진행 불가·요구 기능 공백, P2=안내·상태·복구 불일치, P3=경미한 표현/후속. **미검증은 결함 확정과 구분**한다.
- 캡처는 브라우저 본문만 저장하며 실제 URL 해시·토큰·인증 쿠키를 담지 않는다. 계정·매장·주문은 합성 값이고, 비밀번호/이메일/읽기 전용 링크 입력·전화 링크·fixture에 하드코딩된 인명은 가린다.

## 흐름별 빈 곳 목록

아래 관찰은 합성 UI와 코드 대조의 범위다. 실행 캡처·실패 세부는 뒤의 실행 기록을 함께 본다. P0가 확인됐다는 주장은 없으며 전체 보안·운영 성공 판정도 아니다.

| 단계 | 화면·들어가는 길 | 확인할 동작·이미 있는 경로 | 빈 곳 / 미검증 / 다른 화면과의 차이 | 우선·담당 |
|---|---|---|---|---|
| 1-1 주문 링크 | `/revenue/pricing/links` → `/pricing-document` / `/store` | 링크 종류·열림/주문 수, 공개 문서, 만료·회수 안내, 개통 막다른 화면→기존 매장 로그인 | 공개·전체상품·받은 문서·매장별 링크가 실제 회원·회사 범위로 끝까지 이어지는 서버 검증은 대역으로 대신할 수 없음. 실제 QR 스캔·다른 회사 부정 접근·발행/짧은 링크 영속 발급 미실행 | P1 검증 문턱·09 |
| 1-2 주문·장바구니·접수 | `/store` → 주문하기 → 장바구니 → 주문 확인 → 접수 완료 | 상품·수량, 장바구니 유지/확인, 서버 응답 주소·금액, 배송 현황 진입 | CX-157 열린 주문 합치기·revision 경쟁·마감/최소금액 실제 서버 통합은 별도. 본 UI 대역의 접수 성공은 운영 주문 생성 증거가 아님 | P1 검증 문턱·Claude Code |
| 1-3 결제 현황 | `/store?view=history` | 현재 입금 계좌 안내·주문/전표 금액 표시 경로 존재 | 주문별 결제 대기/입금 확인 및 월 주문·미결제 합계의 전용 표시를 현재 메뉴/내역 코드에서 찾지 못함. 수령 이상 없음 확인은 입금 확인이 아님 | P1 기능 공백·05 |
| 1-4 주문 현황·목록 | `/store?view=history` → 주문 상세 | 배송일·상태·금액·품목·전표 | `StoreOrderHistory`의 자체 steps는 submitted='접수 대기', received='접수'. 공통 `storeOrderStatusLabel` 및 새 배송 확인과 상태 이름 대조 필요. 기간 필터·작성자/변경 이력·잠김 서버 연결은 별도 확인 | P2 상태 불일치·Claude Code |
| 1-5 매장 배송 현황 | 접수 완료→배송 현황 보기 / 내역 상세 | 상태 단계·주문 금액·배송일 표시 경로 | 실제 완료 시각·사진 권한·예정 시간대·받은 수량의 서버 원천, 고객사/기사와 같은 이벤트 연결 미검증 | P1 검증 문턱·02 |
| 1-6 고객사 주문 관리 | `/orders` → 매장명→상세 | 목록·기간/상태·검색·금액·배송정보·상세, 빈/오류 응답 | 확인·취소·출고·완료의 영속 상태 전이, 재확인·새 주문 배지와 CX-157 1건 보장은 미검증. 대역 목록 3행을 실제 합치기 증거로 쓰지 않음 | P1 검증 문턱·Claude Code/09 |
| 2-1 출고·코스 배정 | `/orders/fulfillment` → `/routes/today` | 출고 품목 합계·피킹/상차 인쇄 경로, 코스 화면 | 읽기 모델은 `received` 앱 주문의 줄을 읽음. 엑셀 원천·수량을 출고 합계에 더하는 연결 증거 필요. 자동 후보→사람 확정→기사 투영 영속 연결 미검증 | P1 연결 공백·03 |
| 2-2 기사 화면 | `/mobile/today`; 별도 `/mobile/today/cx108-preview` | 실제 fixture 코스 화면 및 3정류장 부품 preview를 구분 | preview의 3정류장은 엑셀 업로드/확정 결과가 아님. 실제 담당 기사 권한·상세주소·출입 비밀번호 열람 감사·도착/완료/못함 저장·사진/받은 수량 연결 미검증 | P1 검증 문턱·08 |
| 2-3 매장 수령 | 내역→주문 상세→수령 확인→이상 있음 | 기존 전표 revision 기준 수령 확인·이상 내용 텍스트 입력 | 현재 `StoreOrderReceiptAction`은 이상 내용 textarea만 있으며 사진 첨부·구조화된 차이 수량 입력이 없음. '전표 이상 신고'와 '실제 수령 수량 차이' 계약 구분 필요. 고객사 신고 표시 연결 미검증 | P1 기능/연결 공백·02 |
| 2-4 교차 상태 | 기사→매장→고객사 화면 | 각 화면의 표시 상태와 날짜를 읽기 대조 | 같은 완료 이벤트/시각을 세 화면이 읽고 다음 진입에 일치하는 실제 통합 증거 없음. 서로 독립된 mock 응답이 같은 문구를 보여도 통합 통과 아님 | P1 검증 문턱·07 |
| 2-5 CX-162 | `/routes/today`의 엑셀 배송 매장 업로드 예정 입구 | 아래 3매장 시나리오로 점검 기준 고정 | 기준 main에서 업로드/열 맞춤/매칭/멱등 정류장/출고 합계 통합을 확인할 UI·실행 근거 없음. 담당 구현 후 격리 시험 필요. 새 고객 자동 생성 금지 | P1 신규 흐름 공백·01/03 |

## CX-162 합성 3매장 점검표

실제 고객 파일을 복사하지 않는다. 같은 합성 회사의 **기존** 고객 A·B·C만 사용한다. A는 사업자번호, B는 거래처코드로 자동 일치하도록 fixture를 구성하고, C는 이름만 비슷하고 자동 일치하지 않게 해 사람이 기존 C를 선택한다. 새로운 고객 행 생성 기대값은 항상 0이다. 아래는 **실행 예정/미검증**이며 실제 정류장 3개를 관찰했다는 뜻이 아니다.

| 순서 | 입력·행동 | 기대 결과·확인할 불변량 |
|---|---|---|
| 1 | 합성 xlsx와 csv의 열을 매핑. A·B·C 각 1행, C는 유사 상호만. 배송일 공란/명시 행 각각 포함 | 2자동·1확인 필요. 공란 배송일은 KST 오늘, 회사별 열 기억. 파일 값만으로 다른 회사 고객 선택 불가 |
| 2 | C를 기존 고객으로 선택 | 정류장 정확히 3, 새 고객 0. 매칭 선택의 행 키 기억. 취소/오류 재시도 뒤 동일 결과 |
| 3 | 같은 파일 재업로드·동시 재업로드, 같은 매장·배송일의 앱 주문 동시 도착 | 정류장 3 유지. 파일/행 멱등 키와 회사/고객/배송일 중복 방지. 메모·수량 누적 중복 0 |
| 4 | 권역 기본 차량/코스, 권역 없는 고객, 휴무 겹침, 상세주소 공란 | 권역 기본 배정·무권역 배정 필요. 휴무/상세주소는 확인 필요 표시, 임의 신규 등록·배송일 이동·자동 차단 없음 |
| 5 | 순서 제안 뒤 사람이 코스 확정 | 확정 전후 상태 구분. 확정 후 담당 기사 `/mobile/today`에 동일 3정류장·순서·주소·상세·메모. 다른 기사/회사 미노출 |
| 6 | 같은 품목·같은 단위의 **별도 주문**으로 A=엑셀2+앱1, B=3, C=4 구성 | 매장별 3/3/4, 출고 합계 10. 재업로드 뒤 10 유지. 피킹·상차 인쇄와 기사 품목 수량 대조 |
| 7 | 앱 주문과 ERP 엑셀이 **동일 실제 주문의 이중 자료**인 케이스 | 정류장 중복뿐 아니라 품목 수량 이중 계산도 차단할 계약 필요. 단순 합산 10 시나리오와 별개로 담당자가 source key·우선순위를 확정 |

`/api/routes/sequence`는 거리 캐시 저장 코드가 있으므로 이번 운영 읽기 점검에서는 호출하지 않는다. 합성 환경에서도 외부 지도 API·운영 저장소 연결 없이 대역/격리 저장소로만 검증해야 한다. 가격·금액 계산 및 새 자동 고객 생성은 CX-162 범위 밖이다.

## 실행 기록·캡처

2026-11-30 KST, main `13e1e409950f147d886a8b658b409127553ffa73`에서 실행했다. PR 작성 직전 fetch한 main도 같은 SHA다. `npm run build`는 컴파일·타입 검사·lint·페이지 생성까지 종료 코드 0이다(기존 lint 경고 있음). OneDrive 안 첫 빌드는 컴파일 지연으로 중단하고 별도 작업트리에서 완료했다. 제품 빌드 실패로 판정하지 않는다.

브라우저는 loopback 서버에만 연결하고 외부 출처 요청을 차단했다. 기존 `tests/e2e/store-mobile-checkout.spec.ts` payload와 기존 history/activation fixture를 재사용했다. 공개 문서는 격리 서버에서만 공유 gate를 켜고 API 응답을 합성 값으로 대역했다. 운영 gate는 읽거나 변경하지 않았다. 합성 로그인은 로컬 세션만 만들었고 주문 PUT도 브라우저 응답 대역이므로 운영·로컬 DB 쓰기 모두 없다. 출고 확정·코스 확정·기사 운행/완료 저장·수령 신고 전송은 누르지 않았다.

캡처 링크는 아래의 `assets/2026-11-30-order-delivery-flow-audit/`에 있다. PC와 모바일에서 문서 자체의 가로 넘침은 관찰되지 않았다. 내부 표·탭의 가로 스크롤과 모든 버튼의 44px 충족 여부를 전수 통과했다는 의미는 아니다.

| 단계·관찰 | PC 1440 | 모바일 390 | 실제 결과·제한 |
|---|---|---|---|
| 1-1 개통 오류→로그인 | [개통](assets/2026-11-30-order-delivery-flow-audit/01-activation-1440.png) · [로그인](assets/2026-11-30-order-delivery-flow-audit/02-store-login-1440.png) | [개통](assets/2026-11-30-order-delivery-flow-audit/01-activation-390.png) · [로그인](assets/2026-11-30-order-delivery-flow-audit/02-store-login-390.png) | 개통용 hash 없음 안내에서 기존 `/store`로 이동。이 격리 설정에서는 '매장 로그인이 준비 중입니다. 받은 문서 링크를 이용해 주세요' 안내만 표시되어 독립 로그인은 진행 불가. 운영 설정과 동일하다는 주장은 아님. 카카오 실제 인증·계정 연결 미실행 |
| 1-1 링크 관리 | [관리](assets/2026-11-30-order-delivery-flow-audit/17-link-management-1440.png) | [관리](assets/2026-11-30-order-delivery-flow-audit/17-link-management-390.png) | 합성 기존 링크 1개, 열림 2·주문 1 표시. 신규 발행·QR 스캔·집계 영속성 미검증 |
| 1-1 공개 문서 | [정상](assets/2026-11-30-order-delivery-flow-audit/18-public-document-1440.png) · [만료](assets/2026-11-30-order-delivery-flow-audit/19-public-expired-1440.png) · [회수](assets/2026-11-30-order-delivery-flow-audit/20-public-revoked-1440.png) | [정상](assets/2026-11-30-order-delivery-flow-audit/18-public-document-390.png) · [만료](assets/2026-11-30-order-delivery-flow-audit/19-public-expired-390.png) · [회수](assets/2026-11-30-order-delivery-flow-audit/20-public-revoked-390.png) | 정상 12,000원·주문 시작 입구. 만료 시 가격 숨김·주문 기간 종료. 회수 404 응답의 사용 불가 안내. 서버 권한 판정 자체는 미검증 |
| 1-2 상품·장바구니 | [상품](assets/2026-11-30-order-delivery-flow-audit/03-order-products-1440.png) · [장바구니](assets/2026-11-30-order-delivery-flow-audit/04-cart-1440.png) | [상품](assets/2026-11-30-order-delivery-flow-audit/03-order-products-390.png) · [장바구니](assets/2026-11-30-order-delivery-flow-audit/04-cart-390.png) | 합성 양파 1망·12,000원. PC는 표 수량 blur 반영과 옆 장바구니, 모바일은 증감 버튼과 별도 장바구니 |
| 1-2 확인·접수 | [접수 안내](assets/2026-11-30-order-delivery-flow-audit/06-order-received-1440.png) | [확인](assets/2026-11-30-order-delivery-flow-audit/05-order-confirm-390.png) · [접수](assets/2026-11-30-order-delivery-flow-audit/06-order-received-390.png) | PC는 '후결제로 주문 신청'→접수 안내·장바구니 비움. 모바일은 별도 확인→접수 완료·합성 주문번호. PC 별도 확인/완료 region은 없음: 동일 단계 요구 여부를 Claude가 판단(P2 흐름 차이). 최소금액·마감·합치기는 실제 서버 미검증 |
| 1-3/1-4 내역 | [내역](assets/2026-11-30-order-delivery-flow-audit/08-store-history-1440.png) | [내역](assets/2026-11-30-order-delivery-flow-audit/08-store-history-390.png) | 기존 fixture의 배송일·상태·금액 표시. 결제 대기/입금 확인·월 합계 전용 화면 확인 불가(P1). 실제 전표 열기 미실행 |
| 1-5 배송 확인 | PC는 내역 경로 관찰, 별도 모바일 페이지 없음 | [접수 상태](assets/2026-11-30-order-delivery-flow-audit/07-delivery-submitted-390.png) | 접수 직후 배송 현황 이동·배송일/금액 표시. 기사 완료 시각·사진·수량 연결 미검증 |
| 1-6 고객사 주문 | [목록](assets/2026-11-30-order-delivery-flow-audit/09-customer-orders-1440.png) · [상세](assets/2026-11-30-order-delivery-flow-audit/10-customer-order-detail-1440.png) | [목록](assets/2026-11-30-order-delivery-flow-audit/09-customer-orders-390.png) · [상세](assets/2026-11-30-order-delivery-flow-audit/10-customer-order-detail-390.png) | 합성 접수/배송 중/완료 3행과 상세 주소·주문자·상태 이력·합계 표시. 상단에는 '로그인을 확인해 주세요'가 병존: 로컬 세션/회사 컨텍스트 일부는 준비되지 않았고 주문 응답만 대역했기 때문. 정상 인증 종단 성공으로 주장하지 않음 |
| 2-1 출고 | [출고](assets/2026-11-30-order-delivery-flow-audit/13-fulfillment-1440.png) | [출고](assets/2026-11-30-order-delivery-flow-audit/13-fulfillment-390.png) | 합성 동일 SKU의 다른 권역·차량 행 3망/2망 표시 모델, 총 5망 입력. 화면은 그룹 2품목으로 집계. 전체 수량 열/인쇄물의 5망 대조는 미실행. 확정 시 원장·재고 반영 경고 표시, 확정 안 함 |
| 2-1/2-5 코스 | [오늘 코스](assets/2026-11-30-order-delivery-flow-audit/14-route-planning-1440.png) | [오늘 코스](assets/2026-11-30-order-delivery-flow-audit/14-route-planning-390.png) | 기존 코스 화면만 관찰. 지도 외부 연결 차단·실제 배정 데이터 없음. CX-162 파일 입력/매칭·재업로드·동시성·확정 후 3정류장 미검증 |
| 2-2 기사 기본 | [기사](assets/2026-11-30-order-delivery-flow-audit/15-driver-today-1440.png) | [기사](assets/2026-11-30-order-delivery-flow-audit/15-driver-today-390.png) | 로딩 완료 뒤 0/0·매장 등록 필요·위치 권한 안내. 운영 기사에게 실제 정류장이 없다는 뜻 아님. 외부 지도·위치 권한을 승인하지 않음 |
| 2-2 기사 부품 preview | [preview](assets/2026-11-30-order-delivery-flow-audit/16-driver-preview-1440.png) | [preview](assets/2026-11-30-order-delivery-flow-audit/16-driver-preview-390.png) | 기존 합성 3정류장과 사진/문제 품목/메시지/완료 슬라이더 입구. 사진·완료 저장 미실행. CX-162 코스 확정 결과와 구분 |
| 2-3 수령 차이 | [이상 내용](assets/2026-11-30-order-delivery-flow-audit/21-store-receipt-dispute-1440.png) | [이상 내용](assets/2026-11-30-order-delivery-flow-audit/21-store-receipt-dispute-390.png) | 주문 상세→이상 있음→텍스트 입력 입구 관찰. 사진/수량 입력 공백(P1), 신고 전송·고객사 표시 미검증 |
| 2-4 같은 이벤트 | 위 세 역할의 독립 캡처 | 위 세 역할의 독립 캡처 | 공통 영속 이벤트를 만들지 않았으므로 통합 통과 아님. 운영 쓰기 금지와 격리 통합 데이터 미구성이 이유 |

### 로딩·빈 화면·오류와 판정

| 영역 | 실제 본 상태 | 실패/미검증 경계·심각도 |
|---|---|---|
| 고객사 주문 | [빈 PC](assets/2026-11-30-order-delivery-flow-audit/11-orders-empty-1440.png) · [빈 390](assets/2026-11-30-order-delivery-flow-audit/11-orders-empty-390.png), [오류 PC](assets/2026-11-30-order-delivery-flow-audit/12-orders-error-1440.png) · [오류 390](assets/2026-11-30-order-delivery-flow-audit/12-orders-error-390.png) | 대역 빈 배열의 주문 없음, 500의 합성 조회 실패/재시도 안내. 실제 장애 복구·회사 인증 연결은 미검증(P1 검증 문턱) |
| 개통/공유 | hash 없음·만료·회수 안내를 양 폭에서 관찰 | 공유 gate OFF 시 404를 먼저 관찰. 격리 gate ON 뒤 정상/만료/회수 확인. 운영 장애로 분류하지 않음 |
| 기사 | 일시 로딩 후 0정류장/위치 권한 필요, preview 3정류장 | 초기 `main`만 기다린 캡처는 로딩 중이어서 의미 있는 본문 대기 후 교체. 지도 실패는 외부 차단 환경. 운영 지도 장애로 분류하지 않음 |
| 매장 주문/출고/코스 | 정상 합성 응답·빈 장바구니·기본 빈 코스 | 상품 0개·API 실패·권한 거부·출고/코스 저장 실패를 각각 주입하지 않아 미검증. 단계별 안내의 전수 검증을 주장하지 않음 |
| 자동화 보완 | 반응형 숨김 중복 텍스트와 PC/모바일 서로 다른 버튼/완료 영역 때문에 대기 timeout 발생 | 보이는 요소/PC 안내로 선택자를 수정해 해당 관찰만 보완. 수량 입력은 blur 후 반영됨. 이는 제품 주문 실패 근거가 아님 |

이번 관찰로 확인한 P0는 없다. P1은 결제 현황·수령 수량/사진·CX-162 기능/연결 공백 및 명시한 통합 검증 문턱, P2는 상태 이름과 PC/모바일 확인 단계 차이다. P3로 별도 분리할 직접 근거는 없다. 미검증 항목은 구현 결함으로 단정하지 않는다.

![모바일 주문 확인](assets/2026-11-30-order-delivery-flow-audit/05-order-confirm-390.png)

![모바일 접수 완료](assets/2026-11-30-order-delivery-flow-audit/06-order-received-390.png)

![기사 합성 preview — 실제 배정 결과 아님](assets/2026-11-30-order-delivery-flow-audit/16-driver-preview-390.png)

### 코드 대조 근거

- [매장 주문·PC/mobile 분기](../../components/storefront-workspace.tsx): `mobileOrder`는 `!desktop`일 때만 별도 단계, `submit()` 응답 후 안내와 장바구니 초기화. [기존 합성 주문 시험](../../tests/e2e/store-mobile-checkout.spec.ts)의 응답 계약 재사용.
- [상태 원천](../../domains/order/store-order-status.ts)과 `StoreOrderHistory` 자체 단계 이름 대조. 주문 상태와 수령 확인/입금 상태를 같은 것으로 보지 않는다.
- [출고 읽기](../../lib/order-fulfillment-read.ts): 확인된 앱 주문과 품목 읽기 범위. CX-162 엑셀 원천 통합은 별도 근거 필요.
- [R22 지시서](../dispatch/2026-11-30-R22-order-delivery-flows.md)의 모든 1-1~1-6·2-1~2-5를 위 표에 대응했다. 공유 현황판은 수정하지 않았다.

## 후속 PR 분리 기준

1. 05: 후결제 현황을 수령 확인과 구분해 읽기 모델/월 합계/입금 상태 계약부터 확인. 새 결제 수단 추가 없음.
2. Claude Code: 공통 상태 명칭·잠김/작성자/변경 이력·CX-157 실제 서버 연결. 본 점검방은 잠금 파일 수정 없음.
3. 02/07/08: 한 완료 이벤트의 상태·시각·사진·받은 수량·이상 신고를 매장/기사/고객사 세 화면에 연결하는 격리 종단 증거 확보.
4. 01/03: CX-162 기존 고객만·2자동1확인·멱등·정류장3·출고합계10·확정 후 기사3정류장의 합성 통합 증거 확보.

화면 빈 곳을 발견했다고 운영 기능 ON·DB 적용·배포·실주문/실배송을 승인한 것은 아니다.
