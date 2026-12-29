import { describe, expect, it } from "vitest";
import { customerAddErrorMessage, storeOrderErrorMessage } from "../lib/pricing/store-order-error-message";

// CX-157: DB 쓰기 경로가 내는 코드가 모두 사람이 읽는 안내로 바뀌고, 서로 다른 코드는 서로 다른 안내가 된다.
const STORE_CODES = ["order_locked_cutoff", "order_locked_confirmed", "order_locked_document_confirmed", "order_locked_delivery_day",
  "order_locked_status", "open_order_exists", "open_order_other_account", "order_revision_conflict"];
const CUSTOMER_ADD_CODES = ["order_add_not_ready", "order_add_blocked", "order_locked_document_confirmed", "order_locked_delivery_day", "order_locked_status", "order_add_past_delivery",
  "order_revision_conflict", "open_order_exists", "order_add_idempotency_conflict", "Product unavailable", "Price unavailable", "Minimum order not met", "order_add_invalid_request"];

describe("store order error messages", () => {
  it("매장 화면: 모든 새 오류 코드에 코드 이름이 없는 한글 안내가 있다", () => {
    const messages = STORE_CODES.map((code) => storeOrderErrorMessage(`rpc failed: ${code}`));
    for (const message of messages) expect(message).toMatch(/[가-힣]/);
    for (const message of messages) expect(message).not.toMatch(/order_|_exists|_conflict/);
    expect(new Set(messages).size).toBe(STORE_CODES.length);
  });
  it("모르는 오류는 null로 두어 호출한 쪽의 기본 안내를 쓴다", () => {
    expect(storeOrderErrorMessage("Delivery date unavailable")).toBeNull();
  });
  it("유통사 품목 추가: 모든 코드에 한글 안내, 알 수 없는 오류도 기본 안내", () => {
    for (const code of CUSTOMER_ADD_CODES) expect(customerAddErrorMessage(`x ${code}`)).toMatch(/[가-힣]/);
    expect(customerAddErrorMessage("boom")).toContain("새로고침");
    expect(customerAddErrorMessage("order_locked_cutoff")).not.toContain("마감 시간이 지나");   // 마감은 이 경로에서 오류가 아니다
  });
});
