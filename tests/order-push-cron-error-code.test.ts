import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/store/00-core", () => ({ supabaseRequest: vi.fn() }));
vi.mock("../lib/order-push", () => ({ orderPushEnabled: vi.fn() }));
vi.mock("../lib/order-push-sender", () => ({ dispatchOrderPush: vi.fn() }));
import { orderPushErrorCode } from "../lib/order-push-cron";

describe("order push cron error code", () => {
  it("keeps internal codes", () => expect(orderPushErrorCode(new Error("order_push_pilot_company_configuration"))).toBe("order_push_pilot_company_configuration"));
  it("drops free-form messages that could carry data", () => {
    expect(orderPushErrorCode(new Error("push failed for https://fcm.example/endpoint 010-0000-0000"))).toBe("unclassified_Error");
    expect(orderPushErrorCode(new TypeError("Cannot read x"))).toBe("unclassified_TypeError");
    expect(orderPushErrorCode("x")).toBe("unclassified");
  });
});
