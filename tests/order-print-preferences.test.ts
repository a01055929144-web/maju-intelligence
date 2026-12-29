import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_ORDER_PRINT_PREFERENCES, readOrderPrintPreferences, saveOrderPrintPreferences, type OrderPrintPreferences } from "../lib/order-print-preferences";

const values = new Map<string, string>();
const storage: Pick<Storage, "clear" | "getItem" | "setItem"> = {
  clear: () => values.clear(),
  getItem: (key) => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
};
vi.stubGlobal("window", { localStorage: storage });

describe("browser-scoped order print preferences", () => {
  beforeEach(() => storage.clear());

  it("uses the agreed safe defaults", () => {
    expect(readOrderPrintPreferences("company", "account")).toEqual(DEFAULT_ORDER_PRINT_PREFERENCES);
  });

  it("keeps settings separate by company and signed-in account", () => {
    expect(saveOrderPrintPreferences("company-a", "account-a", { ...DEFAULT_ORDER_PRINT_PREFERENCES, showOrderedBy: true })).toBe(true);
    expect(readOrderPrintPreferences("company-a", "account-a").showOrderedBy).toBe(true);
    expect(readOrderPrintPreferences("company-a", "account-b").showOrderedBy).toBe(false);
    expect(readOrderPrintPreferences("company-b", "account-a").showOrderedBy).toBe(false);
  });

  it("reports a rejected browser storage write", () => {
    vi.spyOn(storage, "setItem").mockImplementationOnce(() => { throw new Error("storage blocked"); });
    expect(saveOrderPrintPreferences("company", "account", DEFAULT_ORDER_PRINT_PREFERENCES)).toBe(false);
    expect(readOrderPrintPreferences("company", "account")).toEqual(DEFAULT_ORDER_PRINT_PREFERENCES);
  });

  it("stores only the five allowed booleans and ignores malformed or sensitive fields", () => {
    saveOrderPrintPreferences("company", "account", {
      ...DEFAULT_ORDER_PRINT_PREFERENCES,
      showCompanyPhone: true,
      recipientPhone: "010-1234-5678",
      orderId: "internal-uuid",
      showTotal: false,
    } as OrderPrintPreferences & Record<string, unknown>);
    const [key, raw] = [...values.entries()][0];
    expect(JSON.parse(raw)).toEqual({ ...DEFAULT_ORDER_PRINT_PREFERENCES, showCompanyPhone: true });

    values.set(key, JSON.stringify({ showDeliveryAddress: false, showRequestMemo: "no", recipientPhone: "010-9999-9999" }));
    expect(readOrderPrintPreferences("company", "account")).toEqual({
      ...DEFAULT_ORDER_PRINT_PREFERENCES,
      showDeliveryAddress: false,
    });
  });
});
