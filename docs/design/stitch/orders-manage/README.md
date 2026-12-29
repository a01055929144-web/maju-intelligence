# orders-manage — 주문 관리

- 대응 화면: `/orders` (메뉴 "주문 > 주문 관리"). PC `screen-pc.html` + `pc-1440.png`, 휴대폰 `screen.html` + `phone-390.png`.
- 기능은 `components/order-inbox-workspace.tsx` 그대로: 완료 처리 필요 경고, 오늘 할 일(확인·출고·배송), 상태 탭(전체·새 주문·확인됨·배송 중·배송 완료·취소됨), 기간·기준·매장 이름 검색, 현재 목록 엑셀, 주문서 인쇄, 출고 준비·인쇄, 표(상태·배송일·매장·금액·주문 내용·요청사항·접수 시각·처리), 오른쪽 상세(다음 할 일 카드·품목·공급가/부가세/합계·시가 표시).
- 휴대폰은 표 대신 주문 카드(상태 뱃지·매장·품목 요약·금액·[상세]/[확인|배송 시작] 44px).
- 상태 이름·색은 `domains/order/store-order-status.ts` 규칙(접수=amber, 확인·배송=teal, 완료=emerald, 취소=slate).
- 메뉴는 `lib/customer-navigation.ts` 순서(출고 준비 포함). 가짜 데이터·2026 날짜.
- **한계**: Stitch 생성이 시간 초과돼 HTML을 직접 조립. 운영 캡처 기반 아님. 첫 거래 거래처 확인 창, 변경 이력, 배송 사진, 푸시 알림 설정 카드는 생략(기존 그대로).
- 쓸 공용 부품: `CommonDataTable`(줄 40px·13px), `PageHeader`, `ui/status-badge`, `components/ui/*`.

## 기준 변경 제안
| 항목 | 시안 | 기준 | 비고 |
|---|---|---|---|
| 상태 뱃지 | 모서리 6px 사각 | 6/8/full | 기존 StatusBadge 모양을 따름 |
| 오늘 할 일 칩 | full 둥근 | full 허용 | 기준 안 |
| 경고 띠 | rose 2px 테두리 | 상태색 고정 | 기존 그대로 |
