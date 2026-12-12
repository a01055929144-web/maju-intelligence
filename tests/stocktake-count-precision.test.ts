import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("../lib/auth", () => ({
  getRequestAuthScope: async () => ({ ok: true, companyId: "company-1" }),
  scopeHasCapability: () => true,
}));
vi.mock("../lib/inventory", () => ({
  createAndPostStocktake: create,
  listInventory: vi.fn(), listInventoryIssues: vi.fn(), listInventoryMovements: vi.fn(),
  listUnitConversions: vi.fn(), saveUnitConversion: vi.fn(), searchStocktakeProducts: vi.fn(),
}));

import { POST } from "../app/api/inventory/route";

const request = (value: number, action = "stocktake") => new NextRequest("http://localhost/api/inventory", {
  method: "POST", body: JSON.stringify({
    action, countedOn: "2026-12-03", reason: "합성 실사",
    lines: [{ productId: "fixture-item", countedQuantity: value }],
  }),
});

describe("stocktake quantity precision at the write boundary", () => {
  beforeEach(() => create.mockReset());

  it.each([17.0014, -1, 100_000_000_000])("rejects %s before creating a stocktake", async (value) => {
    expect((await POST(request(value))).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("does not bypass validation when the action is unrecognized", async () => {
    expect((await POST(request(17.0014, "unknown"))).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it.each([17.001, 0, 99_999_999_999.999])("keeps valid quantity %s unchanged", async (value) => {
    create.mockResolvedValue({ status: "posted" });
    expect((await POST(request(value))).status).toBe(200);
    expect(create).toHaveBeenCalledWith("company-1", expect.objectContaining({
      lines: [{ productId: "fixture-item", countedQuantity: value }],
    }), "운영자");
  });
});
