Ponytail: 사용함

# CX-T1 · MAJU 모바일 390px Stitch 브리프

> `6198f384`의 실제 제품 TSX를 시스템 Chrome에서 390×844로 직접 마운트한 합성 캡처다. 실제 로그인·운영 API·고객사 자료는 사용하지 않았다. 캡처는 현행 컴포넌트 구조의 증거이며, Stitch 프롬프트는 별도 설계 제안이다.

### 캡처 근거

| 화면 | 직접 렌더한 제품 본문 | 합성 경계 |
| --- | --- | --- |
| 직원 오늘 | `MobileDriverRouteWorkspace` | 합성 정류장 2곳, 지도 SDK 제외 |
| 직원 리드·가는 길 | `MobileSalesWorkspace` | API 응답 합성, 외부 지도 SDK 제외 |
| 직원 현장 기록 | `FieldRecordPanel` | 합성 대상·위치 권한 성공, 파일 선택·저장 미실행 |
| 직원 주문 | `OrderInboxWorkspace` | 주문 API 빈 응답, `preview` 경계 |
| 매장 홈 | `StoreHomeV2` | 합성 배송일·주문·배송지 |
| 매장 내 매장 | `StoreInformationPanel` | 합성 사업자·배송·보관·구성원 정보, 저장 미실행 |
| 매장 주문 | `StoreOrderPosTile` | 합성 품목·가격·최근 수량 |
| 매장 주문 내역 | `StoreHistoryV2` | 합성 주문 2건 |

셸만 그린 화면은 완료 수에 포함하지 않았다. 외부 지도 SDK, 실제 네트워크, 운영 권한, 쓰기 동작은 측정하지 않았다.

## 1. 고정 디자인 시스템

- 분위기: 현장 업무를 빠르게 끝내는 균형 잡힌 고밀도 앱. 장식보다 다음 행동과 상태를 우선한다.
- 색: 주색은 `teal-700` 하나. 바탕 `#f6f7f9`, 표면 white, 본문 slate-900, 보조 slate-600/500. 상태는 완료 emerald, 대기 amber, 오류 rose, 진행 teal, 종료 slate로 뜻을 고정한다.
- 글자: 앱 기본 Noto Sans KR 계열. 12px 미만 금지, 직원·기사·매장 휴대폰 본문 15px·보조 13px 이상.
- 버튼: 한 화면 주 버튼 하나. 휴대폰 누름 영역 최소 44px, 화면 아래 주 버튼 48px. 기사·직원은 `MobileButton`, 매장은 `StoreButton` 의미를 따른다.
- 모서리: 버튼·입력·배지 6px, 카드·표·창 8px, 아바타·점·토글만 full. 다른 반지름 금지.
- 레이아웃: 390px 단일 열, 가로 넘침 없음. 상단 제목과 하단 메뉴 위치를 화면마다 유지하고, 목록→상세→기록에서도 주 행동 위치를 바꾸지 않는다.
- 금지: 파랑·보라를 주 행동에 사용, 네온/글로우, 큰 둥근 카드, 그림자 남용, 3열 카드, 이모지, 실제 전화·주소·내부 UUID, 자동 발송을 암시하는 문구.
- 모션: 필수 피드백만 `transform`·`opacity`로 짧게 표현한다. 지속 루프·과한 등장 애니메이션은 현장 업무 화면에 사용하지 않는다.

## 2. 화면별 합성 캡처와 Stitch 프롬프트

### 2-1. 직원 · 오늘

![직원 오늘 합성 390](assets/2026-12-29-mobile-brief/employee-today-390.png)

- 목적: 오늘 남은 배송·영업을 한눈에 보고 다음 정류장을 처리한다.
- 주 행동: `사진 찍고 완료`.
- 필수 정보: 운행 호차, 진행 수, 예상 시간·거리, 다음 매장, 품목 수, 전화·길안내, 다음 일정.
- 한국어 프롬프트: `390px MAJU 직원 오늘 화면. 어두운 56px 머리, 배송·신규·영업·가는 길 44px 탭, 다음 정류장 카드 하나와 사진 찍고 완료 48px 청록 버튼, 전화와 길안내 보조 버튼, 하단 오늘·지도·카메라·리드·기록 5칸. Noto Sans KR, 합성 데이터, 모서리 6/8/full, 상태색 고정, 가로 넘침 없음.`
- English prompt: `Design a 390px MAJU employee Today screen with a dark 56px header, four 44px work tabs, one next-stop card, a single 48px teal “Take photo and complete” action, secondary call and directions actions, and a five-item bottom navigation. Use synthetic Korean data, Noto Sans KR, only 6px/8px/full radii, fixed semantic status colors, and no horizontal overflow.`

### 2-2. 직원 · 리드

![직원 리드 합성 390](assets/2026-12-29-mobile-brief/employee-leads-390.png)

- 목적: 추천 리드를 우선순위와 다음 행동으로 빠르게 고른다.
- 주 행동: 리드 한 줄을 눌러 상세 열기.
- 필수 정보: 상호, 합성 지역, 등급, 다음 행동, 검색·추천·오늘 연락·재연락 필터.
- 한국어 프롬프트: `390px MAJU 직원 리드 화면. 기존 직원 셸 유지, 검색 입력 44px, 추천·오늘 연락·재연락 칩 44px, 한 줄 최소 56px의 리드 목록. 상호·지역·다음 행동·A/B/C 등급만 표시하고 실제 전화·주소는 금지. 선택은 청록, 대기는 amber, 한 화면 주 행동 하나.`
- English prompt: `Create a 390px MAJU employee lead list using the existing mobile shell. Include a 44px search field, 44px filter chips, and 56px minimum lead rows showing only synthetic business name, region, next action, and A/B/C grade. Use teal for selection, amber for waiting, no real contact data, and one primary action per screen.`

### 2-3. 직원 · 가는 길

![직원 가는 길 합성 390](assets/2026-12-29-mobile-brief/employee-route-390.png)

- 목적: 다음 정류장까지 이동을 시작한다.
- 주 행동: `길안내 시작`.
- 필수 정보: 지도 자리, 다음 정류장, 예상 시간·거리, 품목 수, 전화.
- 한국어 프롬프트: `390px MAJU 가는 길 화면. 외부 지도 대신 명확한 지도 자리와 현재 다음 핀, 아래 8px 카드에 합성 매장·12분·4.2km·품목 수. 48px 청록 길안내 시작 한 개와 44px 전화 보조 버튼. 하단 5칸 고정, 실제 주소 없음.`
- English prompt: `Design a 390px MAJU Directions screen with a clear map placeholder and one next-stop pin, followed by an 8px-radius card containing a synthetic store, ETA, distance, and item count. Provide one 48px teal Start directions action and one 44px secondary Call action. Keep the five-item bottom nav and show no real address.`

### 2-4. 직원 · 현장 기록

![직원 현장 기록 합성 390](assets/2026-12-29-mobile-brief/employee-record-390.png)

- 목적: 방문 결과·사진·메모를 한 번에 기록한다.
- 주 행동: `기록 저장`.
- 필수 정보: 대상 매장, 정상 완료·부재·일부만 결과, 사진, 메모, 저장 피드백.
- 한국어 프롬프트: `390px MAJU 현장 기록 화면. 대상 합성 매장 카드, 정상 완료·부재·일부만 44px 칩, 사진 1장 추가와 메모 입력, 아래 48px 청록 기록 저장 버튼. 오류는 입력 아래 rose, 전송 대기는 amber, 저장 완료는 emerald.`
- English prompt: `Create a 390px MAJU field-record screen with one synthetic store card, 44px result chips for completed/absent/partial, one photo input, one memo field, and a single 48px teal Save record action at the bottom. Use rose for inline errors, amber for pending upload, and emerald for saved status.`

### 2-5. 직원 · 주문

![직원 주문 합성 390](assets/2026-12-29-mobile-brief/employee-orders-390.png)

- 목적: 접수 주문을 순서대로 확인해 출고 준비로 넘긴다.
- 주 행동: `선택 주문 확인`.
- 필수 정보: 확인 필요 건수, 매장, 품목 수, 배송일, 접수·확인 상태.
- 한국어 프롬프트: `390px MAJU 직원 주문 화면. 상단 오늘 확인할 주문 수, 접수 순서 카드 목록, 각 줄에 합성 매장·품목 수·배송일·상태 배지. 아래 48px 청록 선택 주문 확인 버튼 하나. 금액과 내부 주문 UUID는 표시하지 않는다.`
- English prompt: `Design a 390px MAJU employee order screen with a count of orders requiring review, a received-order list showing synthetic store, item count, delivery date, and semantic status badge, plus one 48px teal Confirm selected order action. Do not display money or internal order UUIDs.`

### 2-6. 매장 · 홈

![매장 홈 합성 390](assets/2026-12-29-mobile-brief/store-home-390.png)

- 목적: 다음 배송·마감을 확인하고 가장 빠른 주문 행동을 시작한다.
- 주 행동: `즐겨찾기로 주문`.
- 필수 정보: 배송일·마감, 즐겨찾기/지난 주문, 진행 주문, 입금 안내.
- 한국어 프롬프트: `390px MAJU 매장 홈. 흰 56px 머리, 배송일·마감 amber 안내, 즐겨찾기로 주문 48px 청록 주 버튼, 진행 주문 카드와 입금 안내. 광고는 docs/design/stitch/store-brief/README.md 4절 A의 홈 배너 자리만 제안하고 기본 주문 행동보다 앞세우지 않는다. 하단 홈·주문·주문 내역·데이터·매장 정보 5칸. 합성 매장만 사용.`
- English prompt: `Create a 390px MAJU store home with a white 56px header, amber delivery/deadline notice, one 48px teal Order favorites action, an active-order card, payment guidance, and a five-item store bottom navigation. If advertising is explored, reserve only the home-banner placement defined by store-brief section 4A and never outrank the ordering action. Use synthetic store data only.`

### 2-7. 매장 · 주문

![매장 주문 합성 390](assets/2026-12-29-mobile-brief/store-order-390.png)

- 목적: 품목을 검색·분류하고 수량을 담아 주문 확인으로 간다.
- 주 행동: `n개 담음 · 주문 확인`.
- 필수 정보: 검색, 분류 칩, 품목·규격·단위·최근 주문·가격, 44px 수량 조절.
- 한국어 프롬프트: `390px MAJU 매장 주문 화면. 검색 44px, 전체·즐겨찾기·행사 칩 44px, 품목 카드에 이름·규격·단위·최근 주문·가격, −/+ 각 44px. 아래 48px 청록 “3개 담음 · 주문 확인” 하나. 단가 숨김 상태에서도 줄이 무너지지 않게 한다.`
- English prompt: `Design a 390px MAJU store ordering screen with a 44px search field, 44px category chips, product rows containing name, specification, unit, recent quantity, and price, plus 44px minus/plus controls. Use one 48px teal “3 items · Review order” action and preserve layout when prices are hidden.`

### 2-8. 매장 · 주문 내역

![매장 주문 내역 합성 390](assets/2026-12-29-mobile-brief/store-history-390.png)

- 목적: 주문 진행 상태를 확인하고 완료 주문을 다시 담는다.
- 주 행동: 진행 주문은 `주문 상세`, 완료 주문은 `다시 담기`.
- 필수 정보: 배송일, 상태, 품목 요약, 합계, 상세·다시 담기.
- 한국어 프롬프트: `390px MAJU 매장 주문 내역. 전체·진행 중·완료 44px 칩, 주문 카드에 배송일·상태 배지·첫 품목 외 n개·합계. 진행 중 카드는 주문 상세 보조 버튼, 완료 카드는 다시 담기 청록 주 버튼. 상태색 의미 고정.`
- English prompt: `Create a 390px MAJU store order history with 44px All/In progress/Completed chips. Each order card shows delivery date, semantic status badge, first item plus remaining count, and total. Use a secondary Order details action for active orders and a teal Reorder action for completed orders.`

### 2-9. 매장 · 내 매장

![내 매장 합성 390](assets/2026-12-29-mobile-brief/store-info-390.png)

- 목적: 배송 정보·구성원·알림 설정을 관리한다.
- 주 행동: 각 항목의 명시적 수정 또는 알림 설정.
- 필수 정보: 매장 역할, 배송 요일, 적치 위치, 구성원 수, 알림 상태.
- 한국어 프롬프트: `390px MAJU 내 매장 화면. 합성 매장과 역할, 배송 요일·적치 위치, 구성원 수, 알림 설정을 8px 카드로 구분. 수정·초대·알림 버튼은 모두 최소 44px, 한 카드에 주 행동 하나. 전화·실주소·실명은 표시하지 않는다.`
- English prompt: `Design a 390px MAJU My Store screen with synthetic store identity and role, delivery weekdays, loading location, member count, and notification settings grouped in 8px-radius cards. Every Edit, Invite, and Notification action is at least 44px, one primary action per card, with no real phone, address, or personal name.`

## 3. 적용 전 확인

- 9장은 모두 실제 제품 본문 TSX 캡처다. 다만 합성 props·빈 API 응답을 사용했으므로 운영 성공이나 실사용 완료 근거로 확대하지 않는다.
- 현행 관찰: 직원 리드는 빈 상태, 가는 길은 위치 권한 안내, 직원 주문은 빈 검색/필터 상태다. 이 상태를 정상 데이터 화면으로 오인하지 않는다.
- 현장 기록은 `FieldRecordPanel`의 정상 입력 본문과 합성 위치 확인 성공 상태를 캡처했지만 사진 선택·저장은 실행하지 않았다.
- 매장 `내 매장`은 `StoreInformationPanel`의 사업자·배송·보관 정보와 구성원 관리 진입을 캡처했지만 알림 설정 상세는 미측정이다.
- 외부 지도, 권한 없음, 로딩, safe-area, 키보드 가림과 실제 API 데이터는 구현 전에 별도 검증한다.
- store-brief 4절 광고는 A 홈 배너·B 주문 중 추천·C 주문 완료 뒤만 후보이며 #2450 보류를 유지한다.
- 적용 범위: 공통 모바일 디자인 브리프. 회사 전용 기능 활성화와 돈·주문·입금 동작은 포함하지 않는다.
