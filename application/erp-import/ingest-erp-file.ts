import { createHash } from "node:crypto";
import { erpFileKind, type ErpFileKind } from "@/domains/erp-import/erp-file-kind";

export type ErpSheet = { name: string; rows: readonly (readonly unknown[])[] };
export type ErpIngestResult = { rowCount: number; reviewCount: number; targetDates: readonly string[]; purchaseCandidates?: unknown };

type Input = {
  companyId: string;
  source: "manual" | "bot";
  bytes: Uint8Array;
  sheets: readonly ErpSheet[];
  selectedKind?: ErpFileKind;
  expectedKind?: ErpFileKind;
  privateObjectPath?: string;
};

type Dependencies = {
  claim(input: Pick<Input, "companyId" | "source"> & { kind: ErpFileKind; fileHash: string }): Promise<{ id: string; claimed: boolean }>;
  runSales(input: Input & { kind: "sales"; fileHash: string }): Promise<ErpIngestResult>;
  runPurchase(input: Input & { kind: "purchase"; fileHash: string }): Promise<ErpIngestResult>;
  complete(id: string, result: ErpIngestResult): Promise<void>;
  fail(id: string): Promise<void>;
};

export async function ingestErpFile(input: Input, dependencies: Dependencies) {
  const fileHash = createHash("sha256").update(input.bytes).digest("hex");
  const detected = erpFileKind(input.sheets.map(sheet => sheet.name));
  const kind = detected ?? input.selectedKind;
  if (!kind) throw new Error("erp_file_kind_required");
  if (input.expectedKind && kind !== input.expectedKind) throw new Error("erp_file_kind_mismatch");
  if (detected && input.selectedKind && detected !== input.selectedKind) throw new Error("erp_file_kind_mismatch");

  const execution = await dependencies.claim({ companyId: input.companyId, source: input.source, kind, fileHash });
  if (!execution.claimed) return { status: "skipped" as const, executionId: execution.id, fileHash };
  let result: ErpIngestResult;
  try {
    result = kind === "sales"
      ? await dependencies.runSales({ ...input, kind, fileHash })
      : await dependencies.runPurchase({ ...input, kind, fileHash });
  } catch (error) {
    try {
      await dependencies.fail(execution.id);
    } catch {
      // History is best-effort here; preserve the original processing failure.
    }
    throw error;
  }
  // A history write failure must not make an already processed file eligible for replay.
  await dependencies.complete(execution.id, result);
  return { status: "processed" as const, executionId: execution.id, fileHash, kind, result };
}
