import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ allowed: vi.fn(), inventoryStatus: vi.fn(), movements: vi.fn() }));
vi.mock("../lib/auth", () => ({
  getRequestAuthScope: async () => ({ ok: true, companyId: "company-1" }),
  scopeHasCapability: mocks.allowed,
}));
vi.mock("../lib/store", () => ({
  supabaseRequest: (path: string, options?: RequestInit) => path === "rpc/inventory_document_status"
    ? mocks.inventoryStatus(path, options)
    : mocks.movements(path),
}));

import { GET } from "../app/api/inventory/documents/[id]/route";

const params = { params: Promise.resolve({ id: "voucher-1" }) };
const request = () => new NextRequest("http://localhost/api/inventory/documents/voucher-1");
const resolved = { resolve_status: "ok", line_count: 1 };

describe("confirmed voucher inventory read", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.allowed.mockReturnValue(true);
  });

  it("shows pending application when the mapping resolves but no movement exists", async () => {
    mocks.inventoryStatus.mockResolvedValue([resolved]);
    mocks.movements.mockResolvedValue([]);

    const response = await GET(request(), params);
    expect(await response.json()).toEqual({ status: [{ ...resolved, resolve_status: "pending_application" }] });
    expect(mocks.movements).toHaveBeenCalledWith(
      "inventory_movements?select=id&company_id=eq.company-1&source_document_id=eq.voucher-1&limit=1",
    );
  });

  it("preserves a resolved status if a scoped movement has been recorded", async () => {
    mocks.inventoryStatus.mockResolvedValue([resolved]);
    mocks.movements.mockResolvedValue([{ id: "movement-1" }]);
    expect(await (await GET(request(), params)).json()).toEqual({ status: [resolved] });
  });

  it("preserves existing unresolved reasons without loading movements", async () => {
    const unresolved = [{ resolve_status: "no_conversion", line_count: 1 }];
    mocks.inventoryStatus.mockResolvedValue(unresolved);
    expect(await (await GET(request(), params)).json()).toEqual({ status: unresolved });
    expect(mocks.movements).not.toHaveBeenCalled();
  });

  it("checks read permission before loading the voucher status or movements", async () => {
    mocks.allowed.mockReturnValue(false);
    expect((await GET(request(), params)).status).toBe(403);
    expect(mocks.inventoryStatus).not.toHaveBeenCalled();
    expect(mocks.movements).not.toHaveBeenCalled();
  });
});
