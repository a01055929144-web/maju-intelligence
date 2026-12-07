import { beforeEach, expect, it, vi } from "vitest";

const requests: string[] = [];
vi.mock("../lib/store", () => ({
  supabaseRequest: vi.fn(async (path: string) => {
    requests.push(path);
    return [{ id: path.includes("A1") ? "o-a" : "o-b", store_account_id: "x", customer_id: null, status: "submitted", known_total: 1000, submitted_at: "2026-12-01T00:00:00Z", lines: [] }];
  })
}));
import { readNewStoreFirstOrders } from "../application/partners/new-store-first-orders";

beforeEach(() => { requests.length = 0; });

it("매장마다 limit=1로 따로 읽고, 빈 ID는 조건에서 뺀다", async () => {
  const result = await readNewStoreFirstOrders("c1", [{ storeAccountId: "A1", customerId: "" }, { storeAccountId: "B1", customerId: "C9" }, { storeAccountId: "", customerId: "" }]);
  expect(requests).toHaveLength(2);
  expect(requests.every((path) => path.includes("limit=1"))).toBe(true);
  expect(requests[0]).toContain("or=(store_account_id.eq.A1)");
  expect(requests[1]).toContain("or=(store_account_id.eq.B1,customer_id.eq.C9)");
  expect(Object.keys(result).sort()).toEqual(["A1", "B1"]);
});
