import { describe, expect, it, vi } from "vitest";
import { ingestErpFile } from "@/application/erp-import/ingest-erp-file";

const input = { companyId: "company-1", source: "manual" as const, bytes: new TextEncoder().encode("fixture"), sheets: [{ name: "판매조회", rows: [] }] };

describe("ingestErpFile", () => {
  it("dispatches detected sales files and records counts", async () => {
    const deps = { findByHash: vi.fn().mockResolvedValue(null), runSales: vi.fn().mockResolvedValue({ rowCount: 3, reviewCount: 1, targetDates: ["2026-12-02"] }), runPurchase: vi.fn(), record: vi.fn().mockResolvedValue({ id: "run-1" }) };
    expect((await ingestErpFile(input, deps)).status).toBe("processed");
    expect(deps.runSales).toHaveBeenCalledOnce();
    expect(deps.runPurchase).not.toHaveBeenCalled();
    expect(deps.record).toHaveBeenCalledWith(expect.objectContaining({ kind: "sales", fileHash: expect.stringMatching(/^[a-f0-9]{64}$/) }));
  });
  it("skips the same company file hash before dispatch", async () => {
    const deps = { findByHash: vi.fn().mockResolvedValue({ id: "old" }), runSales: vi.fn(), runPurchase: vi.fn(), record: vi.fn() };
    expect((await ingestErpFile(input, deps)).status).toBe("skipped");
    expect(deps.runSales).not.toHaveBeenCalled();
  });
  it("rejects a sales workbook on a purchase-only screen", async () => {
    const deps = { findByHash: vi.fn().mockResolvedValue(null), runSales: vi.fn(), runPurchase: vi.fn(), record: vi.fn() };
    await expect(ingestErpFile({ ...input, expectedKind: "purchase" }, deps)).rejects.toThrow("erp_file_kind_mismatch");
  });
});
