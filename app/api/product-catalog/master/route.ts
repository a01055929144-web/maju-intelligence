import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { MAX_ERP_MASTER_ROWS, type ErpMasterRow } from "@/domains/product/erp-master";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { readMasterHistory } from "@/lib/product-master-history";
import { mergeProductMaster, applyProductMaster, previewProductMaster, ProductMasterError, restoreProductMaster } from "@/lib/product-master-import";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const fields = ["code", "sourceName", "name", "spec", "unit", "supplier"] as const;
const uuid = /^[0-9a-f-]{36}$/i;
const fail = (message: string, status: number) => NextResponse.json({ message }, { status });

function readRows(value: unknown): ErpMasterRow[] | null {
  if (!Array.isArray(value) || !value.length || value.length > MAX_ERP_MASTER_ROWS) return null;
  const ok = value.every((row) => row && typeof row === "object" && fields.every((field) => typeof row[field] === "string" && row[field].length <= 300)
    && (row.taxType === undefined || row.taxType === "taxable" || row.taxType === "exempt")
    && row.code.trim() && row.code.length <= 80 && row.name.trim() && row.sourceName.trim());
  return ok ? value.map((row) => ({ ...Object.fromEntries(fields.map((field) => [field, row[field].trim()])), ...(row.taxType ? { taxType: row.taxType } : {}) }) as ErpMasterRow) : null;
}
function readPicks(value: unknown): Record<string, string> | null {
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  return entries.length <= MAX_ERP_MASTER_ROWS && entries.every(([id, code]) => uuid.test(id) && typeof code === "string" && code.length <= 80)
    ? Object.fromEntries(entries.filter(([, code]) => code)) as Record<string, string> : null;
}

/** ERP 품목등록 파일로 품목코드를 맞춘다. preview는 읽기만, apply·restore만 저장한다. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as { action?: string; sourceId?: string; sourceName?: string; targetId?: string; targetName?: string; code?: string; page?: number; companyId?: string; fileName?: string; rows?: unknown; picks?: unknown; expected?: { matched?: unknown; create?: unknown }; importId?: string } | null;
  const scope = await getRequestAuthScope(request, body?.companyId);
  if (!scope.ok || !scope.companyId) return fail("로그인이 필요합니다.", 401);
  if (!isFeatureEnabled("PRICING", scope.companyId) || !isFeatureEnabled("PRODUCT_MASTER_IMPORT", scope.companyId)) return fail("사용할 수 없는 기능입니다.", 404);
  if (!scopeHasCapability(scope, "manage_sales") || scope.customerSession && !canManagePriceSheets(scope.customerSession)) return fail("대표·관리자 권한이 필요합니다.", 403);
  const actor = scope.customerSession?.name || scope.adminSession?.name || "운영자";
  try {
    if (body?.action === "history") {
      const page = body.page ?? 0;
      if (!Number.isSafeInteger(page) || page < 0 || page > 100000 || (body.importId !== undefined &&
        (typeof body.importId !== "string" || !uuid.test(body.importId)))) return fail("조회할 반영 내역을 확인해 주세요.", 400);
      const history = await readMasterHistory(scope.companyId, body.importId, page);
      if (!history) return fail("반영 내역을 찾을 수 없습니다.", 404);
      return NextResponse.json(history, { headers: { "Cache-Control": "no-store" } });
    }
    if (body?.action === "restore") {
      if (!uuid.test(body.importId || "")) return fail("되돌릴 반영을 확인해 주세요.", 400);
      return NextResponse.json(await restoreProductMaster(scope.companyId, body.importId!));
    }
    const rows = readRows(body?.rows), picks = readPicks(body?.picks);
    if (!rows || !picks) return fail("파일 내용을 확인해 주세요.", 400);
    if (body?.action === "merge") {
      const { sourceId, sourceName, targetId, targetName, code } = body;
      if (!sourceId || !targetId || !uuid.test(sourceId) || !uuid.test(targetId) || sourceId === targetId ||
          !sourceName || !targetName || !code || !rows.some(row => row.code === code)) return fail("상품과 코드를 확인해 주세요.", 400);
      await mergeProductMaster(scope.companyId, rows, sourceId, sourceName, targetId, targetName, code);
      return NextResponse.json({ merged: true });
    }
    if (body?.action === "preview") return NextResponse.json(await previewProductMaster(scope.companyId, rows, picks), { headers: { "Cache-Control": "no-store" } });
    const matched = Number(body?.expected?.matched), create = Number(body?.expected?.create), fileName = body?.fileName?.trim() || "";
    if (body?.action !== "apply" || !fileName || fileName.length > 255 || !Number.isSafeInteger(matched) || !Number.isSafeInteger(create)) return fail("저장할 내용을 확인해 주세요.", 400);
    return NextResponse.json(await applyProductMaster({ companyId: scope.companyId, fileName, actor, rows, picks, expected: { matched, create } }));
  } catch (error) {
    if (body?.action === "history") return fail("변경 이력을 불러오지 못했습니다. 다시 시도해 주세요.", 500);
    const message = error instanceof Error ? error.message : "";
    if (error instanceof ProductMasterError || message.includes("를 쓸 수 없습니다")) return fail(message, 409);
    if (message.includes("product_master_restore_not_latest")) return fail("가장 최근 반영만 되돌릴 수 있습니다.", 409);
    if (message.includes("product_master_")) return fail("미리보기 뒤 상품이나 코드가 바뀌었습니다. 아무것도 저장하지 않았습니다. 다시 확인해 주세요.", 409);
    if (body?.action === "merge") return fail("합치기를 완료하지 못했습니다. 상품을 다시 확인해 주세요.", 503);
    console.error("Product master import failed", error);
    return fail("품목 마스터를 처리하지 못했습니다. 저장된 변경은 없습니다. 다시 시도해 주세요.", 500);
  }
}
