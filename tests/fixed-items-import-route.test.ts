import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), enabled: vi.fn(), save: vi.fn(), db: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.auth }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.enabled }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.db }));
vi.mock("@/application/storefront/save-customer-fixed-items", () => ({ saveCustomerFixedItems: mocks.save }));

import { PUT } from "../app/api/customer/fixed-items-import/route";
import { buildFixedItemRetryRows, canRestartFixedItemReview, partitionCompletedStoreRows } from "../components/fixed-items-import-workspace";

const request = (rows = [{ sourceRowNumber: 2, companyName: "합성유통", customerName: "합성매장", productCode: "P-001", defaultQuantity: "2" }], completedCustomerIds: string[] = []) => new NextRequest("https://example.test/api/customer/fixed-items-import", {
  method: "PUT",
  body: JSON.stringify({ rows, completedCustomerIds }),
});

describe("fixed item import route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.enabled.mockReturnValue(true);
    mocks.auth.mockResolvedValue({ ok: true, companyId: "company", customerSession: { companyName: "합성유통", workspaceRole: "owner" } });
    mocks.db.mockImplementation((path: string) => path.startsWith("normalized_customers?")
      ? [{ id: "store", customer_name: "합성매장" }]
      : [{ id: "product", product_code: "P-001" }]);
  });

  it("uses the session company and saves one full store list", async () => {
    const response = await PUT(request());
    expect(response.status).toBe(200);
    expect(mocks.db.mock.calls.every(([path]) => String(path).includes("company_id=eq.company"))).toBe(true);
    expect(mocks.save).toHaveBeenCalledWith({ companyId: "company", customerId: "store", items: [{ productId: "product", defaultQuantity: 2 }] });
  });

  it("keeps the feature default off and rejects non-managers", async () => {
    mocks.enabled.mockReturnValueOnce(false);
    expect((await PUT(request())).status).toBe(404);
    mocks.auth.mockResolvedValueOnce({ ok: true, companyId: "company", customerSession: { companyName: "합성유통", workspaceRole: "sales" } });
    expect((await PUT(request())).status).toBe(403);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("reports partial scope and retries only failed and pending stores", async () => {
    const rows = [
      { sourceRowNumber: 2, companyName: "합성유통", customerName: "합성매장", productCode: "P-001", defaultQuantity: "2" },
      { sourceRowNumber: 3, companyName: "합성유통", customerName: "둘째매장", productCode: "P-001", defaultQuantity: "3" },
    ];
    mocks.db.mockImplementation((path: string) => path.startsWith("normalized_customers?")
      ? [{ id: "store", customer_name: "합성매장" }, { id: "store-2", customer_name: "둘째매장" }]
      : [{ id: "product", product_code: "P-001" }]);
    mocks.save.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("synthetic failure"));
    const failed = await PUT(request(rows));
    expect(failed.status).toBe(500);
    expect(await failed.json()).toMatchObject({ completedCustomerIds: ["store"], completedStores: [{ id: "store", name: "합성매장" }], failedStore: { id: "store-2", name: "둘째매장" }, pendingStores: [] });

    mocks.save.mockClear();
    mocks.save.mockResolvedValue(undefined);
    const retried = await PUT(request(rows, ["store"]));
    expect(retried.status).toBe(200);
    expect(mocks.save).toHaveBeenCalledTimes(1);
    expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ customerId: "store-2" }));
  });

  it("keeps a completed store locked while an operator edits and retries the failed store", async () => {
    const rows = [
      { sourceRowNumber: 2, companyName: "합성유통", customerName: "합성매장", productCode: "P-001", defaultQuantity: "2" },
      { sourceRowNumber: 3, companyName: "합성유통", customerName: "둘째매장", productCode: "P-001", defaultQuantity: "3" },
    ];
    mocks.db.mockImplementation((path: string) => path.startsWith("normalized_customers?")
      ? [{ id: "store", customer_name: "합성매장" }, { id: "store-2", customer_name: "둘째매장" }]
      : [{ id: "product", product_code: "P-001" }]);
    mocks.save.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("synthetic failure"));
    const failed = await PUT(request(rows));
    const result = await failed.json();
    const partition = partitionCompletedStoreRows(rows.map(row => ({
      id: String(row.sourceRowNumber),
      sourceRowNumber: row.sourceRowNumber,
      originalValues: { companyName: row.companyName, customerName: row.customerName, productCode: row.productCode, defaultQuantity: row.defaultQuantity },
      values: { companyName: row.companyName, customerName: row.customerName, productCode: row.productCode, defaultQuantity: row.defaultQuantity },
    })), result.completedStores);
    partition.remaining[0].values.defaultQuantity = "4";
    const retryRows = buildFixedItemRetryRows(partition.completed, partition.remaining);

    mocks.save.mockClear();
    mocks.save.mockResolvedValue(undefined);
    const retried = await PUT(request(retryRows.map(row => ({ sourceRowNumber: row.sourceRowNumber, ...row.values })), result.completedCustomerIds));
    expect(retried.status).toBe(200);
    expect(mocks.save).toHaveBeenCalledTimes(1);
    expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ customerId: "store-2", items: [{ productId: "product", defaultQuantity: 4 }] }));

    partition.remaining[0].values.customerName = "합성매장";
    expect(() => buildFixedItemRetryRows(partition.completed, partition.remaining)).toThrow("완료 매장으로 행을 옮길 수 없습니다");
  });

  it("keeps normalized completed stores locked and blocks review re-entry", () => {
    const rows = [{ id: "2", sourceRowNumber: 2, originalValues: { customerName: "store a" }, values: { customerName: "store a" } }];
    const partition = partitionCompletedStoreRows(rows, [{ id: "store", name: " Store A ", itemCount: 1 }]);
    expect(partition.completed).toHaveLength(1);
    expect(canRestartFixedItemReview(["store"])).toBe(false);
    expect(() => buildFixedItemRetryRows(partition.completed, [{ ...rows[0], id: "3", values: { customerName: "STORE A" } }])).toThrow("완료 매장으로 행을 옮길 수 없습니다");
  });

  it("preserves every completed store across consecutive partial failures", async () => {
    const rows = [
      { sourceRowNumber: 2, companyName: "합성유통", customerName: "첫째매장", productCode: "P-001", defaultQuantity: "1" },
      { sourceRowNumber: 3, companyName: "합성유통", customerName: "둘째매장", productCode: "P-001", defaultQuantity: "2" },
      { sourceRowNumber: 4, companyName: "합성유통", customerName: "셋째매장", productCode: "P-001", defaultQuantity: "3" },
    ];
    mocks.db.mockImplementation((path: string) => path.startsWith("normalized_customers?")
      ? [{ id: "store-1", customer_name: "첫째매장" }, { id: "store-2", customer_name: "둘째매장" }, { id: "store-3", customer_name: "셋째매장" }]
      : [{ id: "product", product_code: "P-001" }]);
    mocks.save.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("second failed"));
    const firstResult = await (await PUT(request(rows))).json();

    mocks.save.mockClear();
    mocks.save.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("third failed"));
    const second = await PUT(request(rows, firstResult.completedCustomerIds));
    const secondResult = await second.json();
    expect(second.status).toBe(500);
    expect(secondResult.completedCustomerIds).toEqual(["store-1", "store-2"]);
    expect(mocks.save).toHaveBeenCalledTimes(2);
    expect(mocks.save.mock.calls.map(([input]) => input.customerId)).toEqual(["store-2", "store-3"]);
  });

  it("reads every reference page before deciding that a store name is unique", async () => {
    const firstPage = Array.from({ length: 1000 }, (_, index) => ({ id: `store-${index}`, customer_name: index ? `매장-${index}` : "합성매장" }));
    mocks.db.mockImplementation((path: string) => {
      if (path.startsWith("product_catalog?")) return [{ id: "product", product_code: "P-001" }];
      return path.includes("offset=1000") ? [{ id: "duplicate", customer_name: "합성매장" }] : firstPage;
    });
    const response = await PUT(request());
    expect(response.status).toBe(400);
    expect(mocks.db.mock.calls.some(([path]) => String(path).includes("normalized_customers?") && String(path).includes("offset=1000"))).toBe(true);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
