import { beforeEach, expect, it, vi } from "vitest";
import { listAllocatableDocuments } from "@/lib/partner-payment-allocations";
import { supabaseRequest } from "@/lib/store";

vi.mock("@/lib/store", () => ({ supabaseRequest: vi.fn() }));

beforeEach(() => vi.mocked(supabaseRequest).mockReset());

it("scopes confirmed sales to the company and partner and subtracts existing allocations", async () => {
  vi.mocked(supabaseRequest)
    .mockResolvedValueOnce([{ id: "doc-1", document_number: "S-1", document_date: "2026-12-01", total_amount: 100000 }])
    .mockResolvedValueOnce([{ document_id: "doc-1", allocated_amount: 20000 }, { document_id: "doc-1", allocated_amount: 30000 }]);
  const rows = await listAllocatableDocuments("company-1", "customer", "customer-1");
  expect(rows[0]).toMatchObject({ allocated_amount: 50000, remaining_amount: 50000 });
  expect(vi.mocked(supabaseRequest).mock.calls[0][0]).toContain("company_id=eq.company-1&customer_id=eq.customer-1&document_type=eq.sale&status=eq.confirmed");
  expect(vi.mocked(supabaseRequest).mock.calls[1][0]).toContain("company_id=eq.company-1&document_id=in.(doc-1)");
});
