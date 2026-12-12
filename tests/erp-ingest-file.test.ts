import { describe, expect, it, vi } from "vitest";
import { ingestErpFile } from "@/application/erp-import/ingest-erp-file";

const input = { companyId: "company-1", source: "manual" as const, bytes: new TextEncoder().encode("fixture"), sheets: [{ name: "판매조회", rows: [] }] };

describe("ingestErpFile", () => {
  it("dispatches detected sales files and records counts", async () => {
    const deps = { claim: vi.fn().mockResolvedValue({ id: "run-1", claimed: true }), runSales: vi.fn().mockResolvedValue({ rowCount: 3, reviewCount: 1, targetDates: ["2026-12-02"] }), runPurchase: vi.fn(), complete: vi.fn(), fail: vi.fn() };
    expect((await ingestErpFile(input, deps)).status).toBe("processed");
    expect(deps.runSales).toHaveBeenCalledOnce();
    expect(deps.runPurchase).not.toHaveBeenCalled();
    expect(deps.claim).toHaveBeenCalledWith(expect.objectContaining({ kind: "sales", fileHash: expect.stringMatching(/^[a-f0-9]{64}$/) }));
    expect(deps.complete).toHaveBeenCalledWith("run-1", expect.objectContaining({ rowCount: 3 }));
  });
  it("skips the same company file hash before dispatch", async () => {
    const deps = { claim: vi.fn().mockResolvedValue({ id: "old", claimed: false }), runSales: vi.fn(), runPurchase: vi.fn(), complete: vi.fn(), fail: vi.fn() };
    expect((await ingestErpFile(input, deps)).status).toBe("skipped");
    expect(deps.runSales).not.toHaveBeenCalled();
  });
  it("rejects a sales workbook on a purchase-only screen", async () => {
    const deps = { claim: vi.fn(), runSales: vi.fn(), runPurchase: vi.fn(), complete: vi.fn(), fail: vi.fn() };
    await expect(ingestErpFile({ ...input, expectedKind: "purchase" }, deps)).rejects.toThrow("erp_file_kind_mismatch");
  });
  it.each([
    ["sales", "판매조회"],
    ["purchase", "구매현황내역"],
  ] as const)("does not reopen an already processed %s file when completing history fails", async (kind, name) => {
    const result = { rowCount: 1, reviewCount: 0, targetDates: ["2026-12-02"] };
    const runSales = vi.fn().mockResolvedValue(result);
    const runPurchase = vi.fn().mockResolvedValue(result);
    const deps = {
      claim: vi.fn()
        .mockResolvedValueOnce({ id: "run-1", claimed: true })
        .mockResolvedValueOnce({ id: "run-1", claimed: false }),
      runSales,
      runPurchase,
      complete: vi.fn().mockRejectedValue(new Error("history unavailable")),
      fail: vi.fn(),
    };
    const workbook = { ...input, sheets: [{ name, rows: [] }] };

    await expect(ingestErpFile(workbook, deps)).rejects.toThrow("history unavailable");
    await expect(ingestErpFile(workbook, deps)).resolves.toMatchObject({ status: "skipped", executionId: "run-1" });
    expect(deps.fail).not.toHaveBeenCalled();
    expect(kind === "sales" ? runSales : runPurchase).toHaveBeenCalledOnce();
  });

  it("preserves the processing error when recording failure also fails", async () => {
    const original = new Error("processing failed");
    const deps = {
      claim: vi.fn().mockResolvedValue({ id: "run-1", claimed: true }),
      runSales: vi.fn().mockRejectedValue(original),
      runPurchase: vi.fn(),
      complete: vi.fn(),
      fail: vi.fn().mockRejectedValue(new Error("history unavailable")),
    };

    await expect(ingestErpFile(input, deps)).rejects.toBe(original);
    expect(deps.fail).toHaveBeenCalledWith("run-1");
    expect(deps.complete).not.toHaveBeenCalled();
  });

  it("marks a claimed execution failed so a later claim may retry", async () => {
    const deps = { claim: vi.fn().mockResolvedValue({ id: "run-1", claimed: true }), runSales: vi.fn().mockRejectedValue(new Error("failed")), runPurchase: vi.fn(), complete: vi.fn(), fail: vi.fn() };
    await expect(ingestErpFile(input, deps)).rejects.toThrow("failed");
    expect(deps.fail).toHaveBeenCalledWith("run-1");
  });
});
