import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const calls: string[] = [];
vi.mock("@/lib/auth", () => ({
  clearStoreSession: async () => { calls.push("store"); },
  clearCustomerSession: async () => { calls.push("customer"); },
  clearAdminSession: async () => { calls.push("admin"); },
}));
import { POST } from "../app/api/store/logout/route";

beforeEach(() => { calls.length = 0; });

it("ST-1: 매장 로그인만 해제한다", async () => {
  const res = await POST(new NextRequest("https://maju.test/api/store/logout", { method: "POST", headers: { origin: "https://maju.test" } }));
  expect(res.status).toBe(200);
  expect(calls).toEqual(["store"]);
});

it("ST-1: 다른 출처 요청은 막는다", async () => {
  const res = await POST(new NextRequest("https://maju.test/api/store/logout", { method: "POST", headers: { origin: "https://evil.test" } }));
  expect(res.status).toBe(403);
  expect(calls).toEqual([]);
});
