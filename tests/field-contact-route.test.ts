import { NextRequest, NextResponse } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ enabled: true, allowed: true, role: "sales", store: vi.fn(), verified: vi.fn() }));
vi.mock("@/lib/field-records/guard", () => ({
  fieldRecordGuard: async () => ({ companyId: "00000000-0000-4000-8000-000000000001", session: { userId: "00000000-0000-4000-8000-000000000002", companyMemberId: "00000000-0000-4000-8000-000000000003", workspaceRole: mocks.role } }),
  fieldRecordReply: (status: number, message: string) => NextResponse.json({ message }, { status }),
  readSmallJson: (request: NextRequest) => request.json()
}));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: () => mocks.enabled }));
vi.mock("@/lib/auth", () => ({ customerHasCapability: () => mocks.allowed, getCustomerOperationalName: () => "합성 담당" }));
vi.mock("@/lib/field-records/storage", () => ({ verifyUploadedMedia: (...args: unknown[]) => mocks.verified(...args) }));
vi.mock("@/lib/store", () => ({ supabaseRequest: (...args: unknown[]) => mocks.store(...args) }));

import { POST } from "@/app/mobile/field/contact/route";

const company = "00000000-0000-4000-8000-000000000001";
const leadId = "00000000-0000-4000-8000-000000000004";
const input = () => ({ leadId, idempotencyKey: "contact-test-0001", capturedAt: new Date().toISOString(), person: "staff", materials: ["flyer"], phone: "01012345678",
  position: null, media: [{ kind: "photo", mimeType: "image/jpeg", path: `${company}/field-records/x/0.jpg`, size: 10 }] });
const request = (body: unknown) => new NextRequest("http://localhost/mobile/field/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

beforeEach(() => {
  mocks.enabled = true; mocks.allowed = true; mocks.role = "sales"; mocks.store.mockReset(); mocks.verified.mockReset();
  mocks.verified.mockResolvedValue({ ok: true });
  mocks.store.mockImplementation(async (path: string) => path.startsWith("business_permit_leads?") ? [{ id: leadId, latitude: null, longitude: null }]
    : path.startsWith("store_order_holidays?") ? [] : { id: "record-id", followUpAt: "2026-12-07T09:00:00+09:00", phoneLast4: "5678" });
});

it("keeps the save route off by default and rejects missing sales rights", async () => {
  mocks.enabled = false;
  expect((await POST(request(input()))).status).toBe(404);
  mocks.enabled = true; mocks.allowed = false;
  expect((await POST(request(input()))).status).toBe(403);
  expect(mocks.store).not.toHaveBeenCalled();
});

it("rejects invalid 010 numbers before any database access", async () => {
  expect((await POST(request({ ...input(), phone: "02012345678" }))).status).toBe(400);
  expect(mocks.store).not.toHaveBeenCalled();
});

it("accepts a queued contact after two days and rejects one older than seven days", async () => {
  expect((await POST(request({ ...input(), capturedAt: new Date(Date.now() - 2 * 86_400_000).toISOString() }))).status).toBe(200);
  mocks.store.mockClear();
  expect((await POST(request({ ...input(), capturedAt: new Date(Date.now() - 8 * 86_400_000).toISOString() }))).status).toBe(400);
  expect(mocks.store).not.toHaveBeenCalled();
});

it("uses the session company, checks uploaded media, and returns only the phone suffix", async () => {
  const response = await POST(request({ ...input(), companyId: "other-company" }));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ phoneLast4: "5678" });
  expect(mocks.verified).toHaveBeenCalledWith(company, "contact-test-0001", expect.any(Array));
  const rpc = mocks.store.mock.calls.find(([path]) => path === "rpc/create_field_contact_v1");
  expect(JSON.parse(rpc?.[1]?.body)).toMatchObject({ p_company_id: company, p_lead_id: leadId, p_phone: "01012345678" });
});

it("blocks a temporary worker without today's assignment", async () => {
  mocks.role = "temporary";
  mocks.store.mockImplementation(async (path: string) => path.startsWith("business_permit_leads?") ? [{ id: leadId, latitude: null, longitude: null }] : []);
  expect((await POST(request(input()))).status).toBe(403);
  expect(mocks.verified).not.toHaveBeenCalled();
});

it("blocks a measured position outside the store radius", async () => {
  mocks.store.mockImplementation(async (path: string) => path.startsWith("business_permit_leads?") ? [{ id: leadId, latitude: 37.5, longitude: 127 }] : []);
  expect((await POST(request({ ...input(), position: { lat: 38, lng: 127, accuracyMeters: 10 } }))).status).toBe(403);
  expect(mocks.verified).not.toHaveBeenCalled();
});
