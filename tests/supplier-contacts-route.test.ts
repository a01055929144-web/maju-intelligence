import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), capability: vi.fn(), feature: vi.fn(), list: vi.fn(), create: vi.fn(), remove: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.auth, scopeHasCapability: mocks.capability }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.feature }));
vi.mock("@/lib/supplier-contacts", () => ({ createSupplierContact: mocks.create, deleteSupplierContact: mocks.remove, listSupplierContacts: mocks.list }));
import { GET, POST } from "../app/api/product-suppliers/[id]/contacts/route";
import { DELETE } from "../app/api/product-suppliers/[id]/contacts/[contactId]/route";

const company = "00000000-0000-4000-8000-000000000001";
const context = { params: Promise.resolve({ id: "supplier-1" }) };
const post = (body: unknown) => new NextRequest("http://localhost/api/product-suppliers/supplier-1/contacts", { body: JSON.stringify(body), method: "POST" });

describe("supplier contacts API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ ok: true, companyId: company });
    mocks.capability.mockReturnValue(true);
    mocks.feature.mockReturnValue(true);
    mocks.list.mockResolvedValue([]);
    mocks.create.mockResolvedValue({ id: "contact-1", supplierId: "supplier-1", role: "직원", name: "합성 담당", isPrimary: false });
  });

  it("defaults OFF without touching the contact store", async () => {
    mocks.feature.mockReturnValue(false);
    expect((await GET(new NextRequest("http://localhost/api/product-suppliers/supplier-1/contacts"), context)).status).toBe(404);
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it("requires manage_sales before reads or writes", async () => {
    mocks.capability.mockReturnValue(false);
    expect((await POST(post({ name: "합성 담당" }), context)).status).toBe(403);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("creates only a non-primary contact for the authenticated company", async () => {
    const response = await POST(post({ role: "직원", name: " 합성 담당 ", phone: "010-0000-0000" }), context);
    expect(response.status).toBe(201);
    expect(mocks.create).toHaveBeenCalledWith(company, "supplier-1", { role: "직원", name: "합성 담당", phone: "010-0000-0000", email: "", memo: "" });
  });

  it("deletes only the requested supplier contact without changing legacy fields", async () => {
    const response = await DELETE(new NextRequest("http://localhost/api/product-suppliers/supplier-1/contacts/contact-1", { method: "DELETE" }), { params: Promise.resolve({ id: "supplier-1", contactId: "contact-1" }) });
    expect(response.status).toBe(200);
    expect(mocks.remove).toHaveBeenCalledWith(company, "supplier-1", "contact-1");
  });
});
