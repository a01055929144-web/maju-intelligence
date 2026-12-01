import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ db: vi.fn(), catalog: vi.fn() }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.db }));
vi.mock("@/lib/pricing/purchase-cost-repository", () => ({ purchaseCostRepository: { list: mocks.catalog } }));
import { purchaseFileRepository } from "../domains/pricing/infrastructure/purchase-file-repository";
const companyId = "00000000-0000-4000-8000-000000000001";
beforeEach(() => { vi.clearAllMocks(); mocks.catalog.mockResolvedValue({ products: [] }); mocks.db.mockResolvedValue([]); });

it("scopes catalog and exclusions to the same company and does not broaden an unknown supplier exclusion", async () => {
  await purchaseFileRepository.load(companyId);
  expect(mocks.catalog).toHaveBeenCalledWith(companyId);
  expect(mocks.db.mock.calls.every(([path]) => path.includes(`company_id=eq.${companyId}`))).toBe(true);
  mocks.db.mockImplementation(async (path: string) => path.startsWith("purchase_cost_excluded_codes")
    ? [{ id: "synthetic", code: "ERP-1", supplier_id: "unknown" }] : []);
  await expect(purchaseFileRepository.load(companyId)).rejects.toThrow("매입처 연결");
});

it("writes only receipt upserts and preserves company/date/supplier/line keys through a partial retry", async () => {
  const rows = Array.from({ length: 501 }, (_, index) => ({ company_id: companyId, dedupe_key: `2026-11-29|합성|${index}` }));
  mocks.db.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("synthetic unavailable"));
  await expect(purchaseFileRepository.saveHistory(companyId, rows)).rejects.toThrow("unavailable");
  mocks.db.mockResolvedValue([]);
  await purchaseFileRepository.saveHistory(companyId, rows);
  expect(mocks.db).toHaveBeenCalledTimes(4);
  expect(mocks.db.mock.calls[0]).toEqual(mocks.db.mock.calls[2]);
  for (const [path, options] of mocks.db.mock.calls) {
    expect(path).toBe("purchase_receipt_lines?on_conflict=company_id,dedupe_key");
    expect(options.method).toBe("POST");
    expect(options.headers.Prefer).toContain("resolution=merge-duplicates");
  }
  await expect(purchaseFileRepository.saveHistory(companyId, [{ company_id: "other" }])).rejects.toThrow("같은 회사");
  expect(mocks.db).toHaveBeenCalledTimes(4);
});
