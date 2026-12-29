import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ supabaseRequest: vi.fn() }));

vi.mock("@/lib/store/00-core", () => ({
  getDefaultCompanyId: () => "company-a",
  getSupabaseConfig: () => ({ url: "https://synthetic.supabase.test", serviceRoleKey: "synthetic-key" }),
  isProductionStoreConfigured: () => true,
  normalizeCompanyKind: (value: string) => value,
  supabaseRequest: mocks.supabaseRequest
}));

import { getCompanySettings, updateCompanySettings } from "@/lib/store";

const legacyRow = {
  id: "company-a",
  name: "합성 유통사",
  business_registration_number: "0000000000",
  business_type: "식자재 유통",
  delivery_complete_message: "기존 완료 문구",
  delivery_issue_message: "기존 이슈 문구",
  delivery_partial_message: "기존 부분 문구",
  notification_phone: "01000000000",
  notification_sender_name: "합성 발신자",
  owner_name: "합성 담당자",
  origin_address: "합성 주소",
  origin_lat: 37.1,
  origin_lng: 127.1,
  sms_sender_phone: "0200000000",
  status: "active",
  telegram_chat_id: "synthetic-chat",
  workspace_type: "company",
  default_quote_margin_percent: 15,
  default_quote_valid_days: 21,
  updated_at: "2026-12-02T00:00:00.000Z"
};

describe("geofence radius settings before the SQL is installed", () => {
  beforeEach(() => mocks.supabaseRequest.mockReset());

  it("retries without only the new column and preserves existing settings", async () => {
    mocks.supabaseRequest
      .mockRejectedValueOnce(new Error("column companies.field_geofence_radius_m does not exist"))
      .mockResolvedValueOnce([legacyRow]);

    const settings = await getCompanySettings("company-a");

    expect(settings).toMatchObject({
      deliveryCompleteMessage: "기존 완료 문구",
      notificationSenderName: "합성 발신자",
      defaultQuoteMarginPercent: 15,
      defaultQuoteValidDays: 21,
      fieldGeofenceRadiusM: undefined
    });
    expect(mocks.supabaseRequest.mock.calls[1][0]).not.toContain("field_geofence_radius_m");
  });

  it("keeps the new column out of legacy general-setting saves", async () => {
    mocks.supabaseRequest.mockResolvedValueOnce([legacyRow]);

    await updateCompanySettings("company-a", {
      section: "general",
      name: "합성 유통사",
      businessType: "식자재 유통",
      ownerName: "합성 담당자",
      originAddress: "합성 주소",
      originLat: 37.1,
      originLng: 127.1
    });

    const request = mocks.supabaseRequest.mock.calls[0][1];
    expect(JSON.parse(request.body)[0]).not.toHaveProperty("field_geofence_radius_m");
  });
});
