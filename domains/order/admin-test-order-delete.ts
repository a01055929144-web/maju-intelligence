const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const ADMIN_TEST_ORDER_DELETE_MAX = 20;

export type AdminTestOrderDeleteInput = { companyId: string; orderIds: string[]; reason: string };

export function parseAdminTestOrderDeleteInput(body: unknown): AdminTestOrderDeleteInput | null {
  if (!body || typeof body !== "object") return null;
  const { companyId, orderIds, reason } = body as Record<string, unknown>;
  if (typeof companyId !== "string" || !UUID.test(companyId) || typeof reason !== "string") return null;
  const trimmed = reason.trim();
  if (trimmed.length < 2 || trimmed.length > 300) return null;
  if (!Array.isArray(orderIds) || orderIds.length < 1 || orderIds.length > ADMIN_TEST_ORDER_DELETE_MAX) return null;
  const ids = orderIds.filter((id): id is string => typeof id === "string" && UUID.test(id));
  if (ids.length !== orderIds.length || new Set(ids).size !== ids.length) return null;
  return { companyId, orderIds: ids, reason: trimmed };
}

const ERRORS: Array<[RegExp, string]> = [
  [/order_delete_blocked_in_delivery/, "배송 중인 주문은 지울 수 없습니다."],
  [/order_delete_blocked_document/, "확정된 전표가 붙은 주문은 지울 수 없습니다."],
  [/order_delete_blocked_linked/, "배송 코스나 배송 사진에 연결된 주문입니다. 코스에서 먼저 제외해 주세요."],
  [/order_delete_not_found/, "이 회사에서 주문을 찾을 수 없습니다. 이미 지워졌을 수 있습니다."],
  [/order_delete_invalid_request/, "사유를 2자 이상 입력해 주세요."],
];

export function adminTestOrderDeleteErrorMessage(message: string): string {
  return ERRORS.find(([pattern]) => pattern.test(message))?.[1] ?? "주문을 지우지 못했습니다. 새로고침한 뒤 다시 시도해 주세요.";
}

/** 함수가 운영에 아직 없을 때(적용 전 배포·롤백) PostgREST 가 돌려주는 오류. */
export function isAdminTestOrderDeleteNotReady(message: string): boolean {
  return /PGRST202|admin_delete_test_store_order_v1.*(does not exist|not find)|Could not find the function/i.test(message);
}
