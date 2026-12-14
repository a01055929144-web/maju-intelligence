import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({ gate: vi.fn(), db: vi.fn() }));
vi.mock("@/lib/pricing/margin-template-gate", () => ({ marginTemplateGate: mocks.gate }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.db }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: vi.fn(() => false) }));
import { POST } from "../app/api/margin-templates/customers/route";

describe("S3-01 catalog store assignment permission", () => {
  beforeEach(() => {
    mocks.gate.mockReset();
    mocks.db.mockReset();
  });

  it("does not reach store data when the company admin gate rejects the request", async () => {
    mocks.gate.mockResolvedValue({ error: NextResponse.json({ message: "권한이 없습니다." }, { status: 403 }) });
    const response = await POST(new NextRequest("http://localhost/api/margin-templates/customers", {
      method: "POST",
      body: JSON.stringify({ companyId: "other-company", customerIds: ["70000000-0000-4000-8000-000000000001"], templateId: null }),
    }));
    expect(response.status).toBe(403);
    expect(mocks.db).not.toHaveBeenCalled();
  });
});
