import { beforeEach, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/store/00-core", () => ({ supabaseRequest: request }));
import { createSupplierContact, deleteSupplierContact } from "../lib/supplier-contacts";

beforeEach(() => vi.clearAllMocks());

it("adds a secondary contact without overwriting the legacy or primary contact", async () => {
  request.mockResolvedValue([{ id: "contact-1", supplier_id: "supplier-1", role: "직원", name: "합성 담당", phone: null, email: null, memo: null, is_primary: false }]);
  await createSupplierContact("company-1", "supplier-1", { role: "직원", name: "합성 담당" });
  const rows = JSON.parse(request.mock.calls[0][1].body);
  expect(rows).toEqual([expect.objectContaining({ company_id: "company-1", supplier_id: "supplier-1", is_primary: false })]);
  expect(rows[0]).not.toHaveProperty("contact_phone");
});

it("deletes only a non-primary contact in the authenticated company and supplier", async () => {
  request.mockResolvedValue([{ id: "contact-1" }]);
  await deleteSupplierContact("company-1", "supplier-1", "contact-1");
  expect(request.mock.calls[0][0]).toContain("company_id=eq.company-1&supplier_id=eq.supplier-1&id=eq.contact-1&is_primary=eq.false");
});

it("does not report success when the primary or requested contact was not deleted", async () => {
  request.mockResolvedValue([]);
  await expect(deleteSupplierContact("company-1", "supplier-1", "contact-1")).rejects.toThrow("대표 연락처");
});
