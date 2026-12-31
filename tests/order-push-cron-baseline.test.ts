import { beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ enabled: vi.fn(), dispatch: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/store/00-core", () => ({ supabaseRequest: vi.fn() }));
vi.mock("../lib/order-push", () => ({ orderPushEnabled: m.enabled }));
vi.mock("../lib/order-push-sender", () => ({ dispatchOrderPush: m.dispatch }));

import { applyFeatureProfileSnapshot } from "../lib/feature-profiles-runtime";
import { dispatchConfiguredOrderPush } from "../lib/order-push-cron";

const pilot = "00000000-0000-4000-8000-0000000000a1", inherited = "00000000-0000-4000-8000-0000000000a2";

beforeEach(() => { vi.clearAllMocks(); m.enabled.mockReturnValue(true); m.dispatch.mockResolvedValue({ sent: 0, failed: 0 }); });

it("기능 묶음 상속으로 펼쳐진 회사가 있어도 정기 발송은 운영에 직접 넣은 1곳만 보고 실패하지 않는다", async () => {
  vi.stubEnv("FEATURE_ORDER_WEB_PUSH_COMPANY_IDS", pilot);
  applyFeatureProfileSnapshot({ reference: pilot, groups: { [inherited]: ["store"] } });
  expect(process.env.FEATURE_ORDER_WEB_PUSH_COMPANY_IDS?.split(",")).toEqual(expect.arrayContaining([pilot, inherited]));
  await expect(dispatchConfiguredOrderPush()).resolves.toMatchObject({ enabled: true });
  expect(m.dispatch).toHaveBeenCalledWith(pilot);
  expect(m.dispatch).not.toHaveBeenCalledWith(inherited);
});
