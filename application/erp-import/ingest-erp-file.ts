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
  findByHash(companyId: string, hash: string): Promise<{ id: string } | null>;
  runSales(input: Input & { kind: "sales"; fileHash: string }): Promise<ErpIngestResult>;
  runPurchase(input: Input & { kind: "purchase"; fileHash: string }): Promise<ErpIngestResult>;
  record(input: Input & { kind: ErpFileKind; fileHash: string; result: ErpIngestResult }): Promise<{ id: string }>;
};

export async function ingestErpFile(input: Input, dependencies: Dependencies) {
  const fileHash = createHash("sha256").update(input.bytes).digest("hex");
  const duplicate = await dependencies.findByHash(input.companyId, fileHash);
  if (duplicate) return { status: "skipped" as const, executionId: duplicate.id, fileHash };

  const detected = erpFileKind(input.sheets.map(sheet => sheet.name));
  const kind = detected ?? input.selectedKind;
  if (!kind) throw new Error("erp_file_kind_required");
  if (input.expectedKind && kind !== input.expectedKind) throw new Error("erp_file_kind_mismatch");
  if (detected && input.selectedKind && detected !== input.selectedKind) throw new Error("erp_file_kind_mismatch");

  const result = kind === "sales"
    ? await dependencies.runSales({ ...input, kind, fileHash })
    : await dependencies.runPurchase({ ...input, kind, fileHash });
  const execution = await dependencies.record({ ...input, kind, fileHash, result });
  return { status: "processed" as const, executionId: execution.id, fileHash, kind, result };
}
