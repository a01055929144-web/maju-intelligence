import { NextRequest, NextResponse } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { POST } from "@/app/api/erp/import/route";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), capability: vi.fn(), store: vi.fn(), purchase: vi.fn(), preview: vi.fn(), confirm: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.auth, scopeHasCapability: mocks.capability }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: () => true }));
vi.mock("@/lib/pricing/feature", () => ({ priceSheetsEnabled: () => true }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.store }));
vi.mock("@/domains/pricing/infrastructure/purchase-file-repository", () => ({ purchaseFileRepository: {} }));
vi.mock("@/application/pricing/import-purchase-file", () => ({ importPurchaseFile: mocks.purchase }));
vi.mock("@/app/api/routes/delivery-import/route", () => ({ POST: mocks.preview, PUT: mocks.confirm }));

const companyId = "00000000-0000-4000-8000-000000000001";
const voucherDate = "2026-12-03";
function request(kind: "sales" | "purchase", name: string, invalid = false) {
  const file = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(file, XLSX.utils.aoa_to_sheet([["header"], ["original"]]), name);
  const bytes = invalid ? new Uint8Array([1, 2, 3]) : new Uint8Array(XLSX.write(file, { type: "array", bookType: "xlsx" }));
  const form = new FormData();
  form.set("file", new File([bytes], "fixture.xlsx"));
  form.set("kind", kind);
  form.set("date", voucherDate);
  form.set("driverName", "합성 담당자");
  form.set("companyId", "ignored-client-company");
  return new NextRequest("http://localhost/api/erp/import", { method: "POST", body: form });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ERP_FILE_INGEST_COMPANY_IDS", companyId);
  mocks.auth.mockResolvedValue({ ok: true, companyId });
  mocks.capability.mockReturnValue(true);
  mocks.store.mockImplementation(async (path: string) => path.startsWith("rpc/")
    ? [{ id: "execution-1", claimed: true }] : [{ id: "execution-1" }]);
});

it("dispatches a verified purchase once, keeping review and candidates in the scoped history", async () => {
  mocks.purchase.mockResolvedValue({ receiptCount: 1, targetDates: [voucherDate],
    reviewRows: [4], returnRows: [], candidates: [{ cost: 10 }] });
  const response = await POST(request("purchase", "구매현황내역"));
  expect(response.status).toBe(200);
  expect(mocks.purchase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
    companyId, kind: "purchase", matrix: [["header"], ["original"]],
  }));
  expect(JSON.parse(mocks.store.mock.calls[0][1].body)).toMatchObject({
    p_company_id: companyId, p_file_kind: "purchase", p_file_sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  expect(mocks.store.mock.calls[1][0]).toContain(`company_id=eq.${companyId}&id=eq.execution-1&result=eq.claimed`);
  expect(JSON.parse(mocks.store.mock.calls[1][1].body)).toMatchObject({
    result: "needs_review", row_count: 1, review_count: 1, purchase_candidates: [{ cost: 10 }],
  });
  mocks.store.mockResolvedValueOnce([{ id: "execution-1", claimed: false }]);
  expect(await (await POST(request("purchase", "구매현황내역"))).json()).toMatchObject({ status: "skipped" });
  expect(mocks.purchase).toHaveBeenCalledOnce();
});

it("confirms sales using the scoped existing preview and row contract", async () => {
  mocks.preview.mockResolvedValue(NextResponse.json({ items: [{
    index: 1, key: "match", method: "name", status: "matched", candidates: [{ address: "합성 주소" }],
    row: { deliveryDate: voucherDate }, routeRow: { customerId: "customer-1", rowKey: "original" },
  }] }));
  mocks.confirm.mockResolvedValue(NextResponse.json({ rows: 1, changeCount: 0 }));
  expect((await POST(request("sales", "판매조회"))).status).toBe(200);
  const confirmed = await mocks.confirm.mock.calls[0][0].json();
  expect(confirmed).toMatchObject({ fileHash: JSON.parse(mocks.store.mock.calls[0][1].body).p_file_sha256,
    confirmations: [{ driverName: "합성 담당자", customerIds: ["customer-1"] }],
    rows: [{ customerId: "customer-1", rowKey: "original", matchKey: "match", rowNumber: 1 }],
  });
  expect(mocks.purchase).not.toHaveBeenCalled();
});

it("does not claim for forbidden, corrupt or mismatched source files", async () => {
  mocks.capability.mockReturnValue(false);
  expect((await POST(request("purchase", "구매현황내역"))).status).toBe(403);
  mocks.capability.mockReturnValue(true);
  expect((await POST(request("purchase", "구매현황내역", true))).status).toBe(400);
  expect((await POST(request("purchase", "판매조회"))).status).toBe(400);
  expect(mocks.store).not.toHaveBeenCalled();
});

it("marks a failed adapter attempt and allows the existing claim contract to retry", async () => {
  mocks.purchase.mockRejectedValueOnce(new Error("fixture failure")).mockResolvedValueOnce({
    receiptCount: 1, targetDates: [voucherDate], reviewRows: [], returnRows: [], candidates: [],
  });
  expect((await POST(request("purchase", "구매현황내역"))).status).toBe(503);
  expect(JSON.parse(mocks.store.mock.calls[1][1].body)).toEqual({ result: "failed" });
  expect((await POST(request("purchase", "구매현황내역"))).status).toBe(200);
  expect(mocks.purchase).toHaveBeenCalledTimes(2);
});
