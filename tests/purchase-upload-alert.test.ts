import { beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/store", () => ({ supabaseRequest: request }));
import { isPurchaseUploadMissing } from "@/application/dashboard/purchase-upload-alert";

const at = (kstTime: string) => new Date(`2026-12-14T${kstTime}+09:00`);

describe("purchase upload alert", () => {
  beforeEach(() => { request.mockReset(); request.mockResolvedValue([]); vi.stubEnv("FEATURE_PURCHASE_UPLOAD_ALERT_COMPANY_IDS", "company-1"); });
  it("alerts from 10:00 KST when nothing was uploaded today", async () => {
    expect(await isPurchaseUploadMissing("company-1", at("09:59:00"))).toBe(false);
    expect(await isPurchaseUploadMissing("company-1", at("10:00:00"))).toBe(true);
    expect(decodeURIComponent(request.mock.calls[0][0])).toContain("created_at=gte.2026-12-14T00:00:00+09:00");
  });
  it("stays quiet after an upload, when unknown, or when off", async () => {
    request.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "batch" }]);
    expect(await isPurchaseUploadMissing("company-1", at("15:00:00"))).toBe(false);
    request.mockRejectedValueOnce(new Error("down"));
    expect(await isPurchaseUploadMissing("company-1", at("15:00:00"))).toBe(false);
    expect(await isPurchaseUploadMissing("company-2", at("15:00:00"))).toBe(false);
  });
});
