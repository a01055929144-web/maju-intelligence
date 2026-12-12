/** CX-157: 주문 쓰기 경로(DB 함수)의 오류 코드를 사람이 읽는 안내로 바꾼다. 모르는 코드는 null. */
const STORE_ORDER_ERRORS: Array<[RegExp, string]> = [
  [/order_locked_cutoff/, "마감 시간이 지나 매장에서는 더 담을 수 없습니다. 유통사에 전화로 문의해 주세요."],
  [/order_locked_document_confirmed/, "유통사가 이미 전표를 확정한 주문이라 매장에서 바꿀 수 없습니다. 유통사에 문의해 주세요."],
  [/order_locked_confirmed/, "유통사가 이미 확인한 주문이라 매장에서 바꿀 수 없습니다. 유통사에 문의해 주세요."],
  [/order_locked_delivery_day/, "이 날짜는 배송하지 않는 날(휴무·배송 요일 아님)이라 주문을 바꿀 수 없습니다. 다른 배송일을 선택해 주세요."],
  [/order_locked_status/, "이미 배송 중이거나 취소·완료된 주문이라 바꿀 수 없습니다. 주문 내역을 새로고침해 주세요."],
  [/order_revision_conflict/, "다른 분이 방금 수정했습니다. 새로 불러온 뒤 다시 확인해 주세요."],
  [/open_order_other_account/, "이 배송일에는 다른 계정이 접수한 주문이 있어 이어 담을 수 없습니다. 유통사에 문의해 주세요."],
  [/open_order_exists/, "이 배송일에는 이미 접수 대기 중인 주문이 있습니다. 주문 내역에서 이어서 수정해 주세요."],
];

export function storeOrderErrorMessage(message: string): string | null {
  return STORE_ORDER_ERRORS.find(([pattern]) => pattern.test(message))?.[1] ?? null;
}

/** 유통사가 마감 뒤 매장 주문에 품목을 직접 추가할 때(customer_add_store_order_lines_v1)의 안내. 마감은 오류가 아니다. */
const CUSTOMER_ADD_ERRORS: Array<[RegExp, string]> = [
  [/order_add_not_ready/, "품목 추가 기능을 준비 중입니다. 잠시 뒤 다시 시도해 주세요."],
  [/order_add_blocked/, "이 회사 설정에서는 마감 뒤 품목 추가를 허용하지 않습니다."],
  [/order_locked_document_confirmed/, "매출 전표가 확정된 주문입니다. 전표 수정 화면에서 바꿔 주세요."],
  [/order_locked_delivery_day/, "배송하지 않는 날의 주문이라 품목을 추가할 수 없습니다."],
  [/order_locked_status|order_add_past_delivery/, "배송 중이거나 지난 주문이라 품목을 추가할 수 없습니다."],
  [/order_revision_conflict/, "매장이 방금 주문을 수정했습니다. 새로고침한 뒤 다시 추가해 주세요."],
  [/open_order_exists/, "같은 배송일에 접수 대기 중인 주문이 따로 있습니다. 그 주문에 추가해 주세요."],
  [/order_add_idempotency_conflict/, "같은 요청이 다른 내용으로 다시 들어왔습니다. 새로고침한 뒤 다시 시도해 주세요."],
  [/Product unavailable/, "판매하지 않는 품목입니다. 품목을 다시 선택해 주세요."],
  [/Price unavailable/, "이 매장에 적용되는 가격이 없는 품목입니다. 단가를 먼저 등록해 주세요."],
  [/Minimum order not met|Order amount too large/, "주문 금액 기준을 확인해 주세요."],
  [/order_add_invalid_request/, "품목과 수량을 다시 확인해 주세요(품목당 한 번, 한 주문 100품목까지)."],
];

export function customerAddErrorMessage(message: string): string {
  return CUSTOMER_ADD_ERRORS.find(([pattern]) => pattern.test(message))?.[1] ?? "품목을 추가하지 못했습니다. 새로고침한 뒤 다시 시도해 주세요.";
}

/** N2: 고객사 수동 배송 완료(customer_complete_store_order_v1)의 안내. */
const COMPLETE_ERRORS: Array<[RegExp, string]> = [
  [/order_complete_not_confirmed/, "아직 확인하지 않은 주문입니다. 먼저 [확인]한 뒤 배송 완료 처리해 주세요."],
  [/order_complete_invalid_status/, "이미 완료됐거나 취소된 주문이라 처리할 수 없습니다. 새로고침해 주세요."],
  [/order_revision_conflict/, "다른 분이 방금 주문을 바꿨습니다. 새로고침한 뒤 다시 처리해 주세요."],
  [/order_complete_future_time/, "완료 시각이 미래입니다. 실제 배송한 시각으로 입력해 주세요."],
  [/order_complete_before_submitted/, "완료 시각이 주문 접수 시각보다 이릅니다."],
  [/order_complete_idempotency_conflict/, "같은 요청이 다른 내용으로 다시 들어왔습니다. 새로고침한 뒤 다시 시도해 주세요."],
  [/order_complete_invalid_request/, "사유(2자 이상)와 완료 시각을 입력해 주세요."],
];
export function completeDeliveryErrorMessage(message: string): string {
  return COMPLETE_ERRORS.find(([pattern]) => pattern.test(message))?.[1] ?? "배송 완료 처리를 하지 못했습니다. 새로고침한 뒤 다시 시도해 주세요.";
}
