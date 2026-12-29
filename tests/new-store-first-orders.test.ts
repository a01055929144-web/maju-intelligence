import { expect, it, vi } from "vitest";

const urls: string[] = [];
vi.mock("../lib/store", () => ({
  supabaseRequest: async (url: string) => {
    urls.push(url);
    const account = /store_account_id\.eq\.([^,)]+)/.exec(url)?.[1];
    return account ? [{ id: `o-${account}`, store_account_id: account, customer_id: null, status: "submitted", known_total: 1000, submitted_at: "2026-12-07T01:00:00Z", lines: [{ product_name: "양파", specification: null, quantity: 1 }] }] : [];
  },
}));
import { readNewStoreFirstOrders } from "../application/partners/new-store-first-orders";

it("매장 201곳 + 빈 customerId가 섞여도 모두 가져오고 빈 ID는 조회에서 뺀다", async () => {
  const stores = Array.from({ length: 201 }, (_, index) => ({ storeAccountId: `s${index}`, customerId: index % 2 ? "" : `c${index}` }));
  const result = await readNewStoreFirstOrders("co", stores);
  expect(Object.keys(result)).toHaveLength(201);
  expect(urls).toHaveLength(201);
  expect(urls.every((url) => url.includes("limit=1") && !/customer_id\.eq\.(,|\))/.test(url) && !url.includes("customer_id.in"))).toBe(true);
  expect(urls.filter((url) => url.includes("customer_id.eq.")).length).toBe(101);
});
