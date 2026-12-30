import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(() => ({ dispatch: vi.fn(), feature: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/order-push-sender", () => ({ dispatchOrderPush: mocks.dispatch }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.feature }));
import { GET } from "../app/api/cron/order-push/route";
const company = "00000000-0000-4000-8000-000000000001", other = "00000000-0000-4000-8000-000000000002";
const get = (authorization?: string, query = "") => GET(new NextRequest(`https://example.test/api/cron/order-push${query}`, { headers: authorization ? { authorization } : {} }));
beforeEach(() => {
  vi.resetAllMocks(); vi.stubEnv("ORDER_PUSH_CRON_SECRET", "synthetic-cron-secret"); vi.stubEnv("CRON_SECRET", undefined);
  vi.stubEnv("FEATURE_ORDER_WEB_PUSH_COMPANY_IDS", undefined);
  mocks.feature.mockReturnValue(true); mocks.dispatch.mockResolvedValue({ sent: 2, failed: 1 });
});
afterEach(() => vi.unstubAllEnvs());
it("requires a configured secret and exact Bearer authentication before dispatch", async () => {
  expect((await get()).status).toBe(401);
  expect((await get("Bearer wrong")).status).toBe(401);
  vi.stubEnv("ORDER_PUSH_CRON_SECRET", undefined);
  expect((await get("Bearer synthetic-cron-secret")).status).toBe(503);
  expect(mocks.dispatch).not.toHaveBeenCalled(); expect(mocks.feature).not.toHaveBeenCalled();
});
it("never falls back to the shared cron secret and accepts the dedicated secret alone", async () => {
  vi.stubEnv("ORDER_PUSH_CRON_SECRET", undefined);
  vi.stubEnv("CRON_SECRET", "synthetic-shared-secret");
  expect((await get("Bearer synthetic-shared-secret")).status).toBe(503);
  expect(mocks.dispatch).not.toHaveBeenCalled(); expect(mocks.feature).not.toHaveBeenCalled();
  vi.stubEnv("ORDER_PUSH_CRON_SECRET", "synthetic-order-push-secret");
  expect((await get("Bearer synthetic-shared-secret")).status).toBe(401);
  expect(mocks.dispatch).not.toHaveBeenCalled(); expect(mocks.feature).not.toHaveBeenCalled();
  vi.stubEnv("CRON_SECRET", undefined);
  vi.stubEnv("FEATURE_ORDER_WEB_PUSH_COMPANY_IDS", company);
  expect(await (await get("Bearer synthetic-order-push-secret")).json()).toEqual({ enabled: true, sent: 2, failed: 1 });
  expect(mocks.dispatch).toHaveBeenCalledExactlyOnceWith(company);
});
it("defaults OFF despite a global flag or a caller-selected company", async () => {
  vi.stubEnv("FEATURE_ORDER_WEB_PUSH", "true");
  const response = await get("Bearer synthetic-cron-secret", `?companyId=${other}`);
  expect(await response.json()).toEqual({ enabled: false, sent: 0, failed: 0 });
  expect(response.headers.get("cache-control")).toBe("no-store"); expect(mocks.dispatch).not.toHaveBeenCalled();
});
it("claims only the single configured representative company once and returns counts", async () => {
  vi.stubEnv("FEATURE_ORDER_WEB_PUSH_COMPANY_IDS", ` ${company},${company} `);
  expect(await (await get("Bearer synthetic-cron-secret", `?companyId=${other}`)).json()).toEqual({ enabled: true, sent: 2, failed: 1 });
  expect(mocks.dispatch).toHaveBeenCalledExactlyOnceWith(company);
});
it("does not dispatch when prerequisites are OFF or the pilot list is invalid/expanded", async () => {
  vi.stubEnv("FEATURE_ORDER_WEB_PUSH_COMPANY_IDS", company); mocks.feature.mockReturnValue(false);
  expect(await (await get("Bearer synthetic-cron-secret")).json()).toMatchObject({ enabled: false });
  for (const value of ["invalid", `${company},${other}`]) {
    vi.stubEnv("FEATURE_ORDER_WEB_PUSH_COMPANY_IDS", value);
    expect((await get("Bearer synthetic-cron-secret")).status).toBe(503);
  }
  expect(mocks.dispatch).not.toHaveBeenCalled();
});
it("redacts provider/device/key errors and disables response caching", async () => {
  vi.stubEnv("FEATURE_ORDER_WEB_PUSH_COMPANY_IDS", company);
  mocks.dispatch.mockRejectedValue(new Error("synthetic-sensitive-provider-detail"));
  const response = await get("Bearer synthetic-cron-secret");
  expect(response.status).toBe(503); expect(await response.text()).not.toContain("synthetic-sensitive-provider-detail");
  expect(response.headers.get("cache-control")).toBe("no-store");
});

it("only the explicitly selected pilot drains a second queue, after the normal dispatch", async () => {
  vi.stubEnv("FEATURE_ORDER_WEB_PUSH_COMPANY_IDS", company);
  vi.stubEnv("ORDER_CUTOFF_PUSH_COMPANY_ID", company);
  await get("Bearer synthetic-cron-secret");
  expect(mocks.dispatch.mock.calls).toEqual([[company],[company,true]]);
});
