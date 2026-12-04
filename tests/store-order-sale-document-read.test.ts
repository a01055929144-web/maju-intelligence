import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.request }));

import { readOrderSaleDocuments } from "@/lib/pricing/store-order-sale-document";

const companyId = "00000000-0000-4000-8000-000000000001";
const orderId = "00000000-0000-4000-8000-000000000002";
const documentId = "00000000-0000-4000-8000-000000000003";
const document = {
  id: documentId,
  source_id: orderId,
  source_key: `order:${orderId}`,
  customer_id: "00000000-0000-4000-8000-000000000004",
  document_number: "SALE-1",
  revision: 3,
  status: "confirmed" as const,
};

beforeEach(() => mocks.request.mockReset());

it("reads only the current document revision receipt without private proof fields", async () => {
  mocks.request.mockResolvedValueOnce([document]).mockResolvedValueOnce([
    { document_id: documentId, revision: 2, status: "disputed", confirmed_at: "2026-12-03T01:00:00Z" },
    { document_id: documentId, revision: 3, status: "confirmed", confirmed_at: "2026-12-04T01:00:00Z" },
  ]);

  const result = await readOrderSaleDocuments(companyId, [orderId]);

  expect(result.get(orderId)).toMatchObject({
    customer_id: document.customer_id,
    receipt: { status: "confirmed", confirmedAt: "2026-12-04T01:00:00Z" },
  });
  const [documentPath, receiptPath] = mocks.request.mock.calls.map(([path]) => path as string);
  expect(documentPath).toContain(`company_id=eq.${companyId}`);
  expect(documentPath).toContain(`source_id=in.(${orderId})`);
  expect(receiptPath).toContain(`company_id=eq.${companyId}`);
  expect(receiptPath).toContain(`document_id=in.(${documentId})`);
  expect(receiptPath).toContain("select=document_id,revision,status,confirmed_at");
  expect(receiptPath).not.toMatch(/memo|photo|store_member|store_account/);
});

it("does not expose a receipt from an older document revision", async () => {
  mocks.request.mockResolvedValueOnce([document]).mockResolvedValueOnce([
    { document_id: documentId, revision: 2, status: "disputed", confirmed_at: "2026-12-03T01:00:00Z" },
  ]);

  expect(await readOrderSaleDocuments(companyId, [orderId])).toEqual(new Map([[orderId, document]]));
});

it("does not expose a receipt while the sale document is still a draft", async () => {
  const draft = { ...document, status: "draft" as const };
  mocks.request.mockResolvedValueOnce([draft]).mockResolvedValueOnce([
    { document_id: documentId, revision: 3, status: "confirmed", confirmed_at: "2026-12-04T01:00:00Z" },
  ]);

  expect(await readOrderSaleDocuments(companyId, [orderId])).toEqual(new Map([[orderId, draft]]));
});
