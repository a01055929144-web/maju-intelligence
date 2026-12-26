import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const mocks = vi.hoisted(() => ({ after: vi.fn(), dispatch: vi.fn(), feature: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/lib/order-push-sender", () => ({ dispatchOrderPush: mocks.dispatch }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.feature }));
import { scheduleOrderPushAfterResponse } from "../lib/order-push-cron";

const company = "00000000-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("FEATURE_ORDER_WEB_PUSH_COMPANY_IDS", company);
  mocks.feature.mockReturnValue(true);
});
afterEach(() => vi.unstubAllEnvs());

it("wakes the existing sender after the response only for an allowed company", async () => {
  expect(scheduleOrderPushAfterResponse(company)).toBe(true);
  expect(mocks.after).toHaveBeenCalledOnce();
  expect(mocks.dispatch).not.toHaveBeenCalled();

  mocks.dispatch.mockRejectedValueOnce(new Error("synthetic provider failure"));
  await mocks.after.mock.calls[0][0]();
  expect(mocks.dispatch).toHaveBeenCalledExactlyOnceWith(company);

  expect(scheduleOrderPushAfterResponse("00000000-0000-4000-8000-000000000002")).toBe(false);
  expect(mocks.after).toHaveBeenCalledOnce();
});

it("schedules both successful storefront order paths after commit", () => {
  const route = readFileSync("app/api/storefront/route.ts", "utf8");
  expect(route.match(/scheduleOrderPushAfterResponse\(store\.companyId\)/g)).toHaveLength(2);
});
