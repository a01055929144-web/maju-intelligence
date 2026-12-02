import { NextRequest, NextResponse } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ enabled: true, allowed: true, role: "sales", store: vi.fn() }));
vi.mock("@/lib/field-records/guard", () => ({
  fieldRecordGuard: async () => ({ companyId: "00000000-0000-4000-8000-000000000001", session: {
    userId: "00000000-0000-4000-8000-000000000002", workspaceRole: mocks.role } }),
  fieldRecordReply: (status: number, message: string) => NextResponse.json({ message }, { status })
}));
vi.mock("@/lib/auth", () => ({ customerHasCapability: () => mocks.allowed }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: () => mocks.enabled }));
vi.mock("@/lib/store", () => ({ supabaseRequest: (...args: unknown[]) => mocks.store(...args) }));

import { GET } from "@/app/mobile/field/team-visit/route";

const leadId = "00000000-0000-4000-8000-000000000003";
const request = (id = leadId) => new NextRequest(`https://fixture.test/mobile/field/team-visit?leadId=${id}`);

beforeEach(() => { mocks.enabled = true; mocks.allowed = true; mocks.role = "sales"; mocks.store.mockReset(); });

it("limits today's colleague visit to the session company and returns only time", async () => {
  mocks.store.mockResolvedValue([{ captured_at: "2026-12-02T01:20:00Z", actor_name: "합성 담당", memo: "합성 메모" }]);
  const response = await GET(request());
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ capturedAt: "2026-12-02T01:20:00Z" });
  const query = String(mocks.store.mock.calls[0][0]);
  expect(query).toContain("company_id=eq.00000000-0000-4000-8000-000000000001");
  expect(query).toContain(`lead_id=eq.${leadId}`);
  expect(query).toContain("actor_user_id=neq.00000000-0000-4000-8000-000000000002");
  expect(query).toContain("photo_count=gt.0");
  expect(query).toContain("select=captured_at");
});

it("rejects invalid targets, disabled feature, missing capability and temporary staff", async () => {
  expect((await GET(request("bad"))).status).toBe(400);
  mocks.enabled = false; expect((await GET(request())).status).toBe(404);
  mocks.enabled = true; mocks.allowed = false; expect((await GET(request())).status).toBe(403);
  mocks.allowed = true; mocks.role = "temporary"; expect((await GET(request())).status).toBe(403);
  expect(mocks.store).not.toHaveBeenCalled();
});
