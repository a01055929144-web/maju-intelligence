import { purchaseMasterFirst } from "@/lib/pricing/purchase-master-first";
import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { POST as previewDeliveryImport, PUT as confirmDeliveryImport } from "@/app/api/routes/delivery-import/route";
import { ingestErpFile } from "@/application/erp-import/ingest-erp-file";
import { importPurchaseFile } from "@/application/pricing/import-purchase-file";
import { erpFileIngestEnabled } from "@/lib/erp-import/history";
import { erpFileKind } from "@/domains/erp-import/erp-file-kind";
import { validDate } from "@/domains/pricing/purchase-cost-date";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { purchaseFileRepository } from "@/domains/pricing/infrastructure/purchase-file-repository";
import { kstToday } from "@/domains/shared/kst-date";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { priceSheetsEnabled } from "@/lib/pricing/feature";
import { supabaseRequest } from "@/lib/store";

export const runtime = "nodejs";

const maxFileBytes = 3_500_000;
const maxRows = 5000;
const maxColumns = 100;
type PreviewItem = {
  index: number;
  key: string;
  method: string;
  status: string;
  candidates: Array<{ address?: string }>;
  row: unknown;
  routeRow?: { customerId: string };
};
class ImportRequestError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const reply = (message: string, status: number) => NextResponse.json({ message }, { status });

function readWorkbook(bytes: Uint8Array) {
  try {
    const workbook = XLSX.read(bytes, { type: "array", sheetRows: maxRows + 2, cellFormula: false });
    const names = workbook.SheetNames;
    const kind = erpFileKind(names);
    if (!kind) throw new ImportRequestError("지원되는 이카운트 판매·구매 시트 이름을 확인해 주세요.");
    const selected = names.filter(name => erpFileKind([name]) === kind);
    if (selected.length !== 1) throw new ImportRequestError("판매 또는 구매 시트를 한 장만 포함해 주세요.");
    const name = selected[0];
    const sheet = workbook.Sheets[name];
    const range = XLSX.utils.decode_range(sheet["!fullref"] || sheet["!ref"] || "A1");
    if (range.e.r >= maxRows + 1 || range.e.c >= maxColumns) {
      throw new ImportRequestError("원본은 머리글 외 최대 5,000행·100열까지 가능합니다.");
    }
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: false, dateNF: "yyyy-mm-dd" });
    if (rows.length < 2) throw new ImportRequestError("원본에 거래 행이 없습니다.");
    return { kind, sheet: { name, rows } };
  } catch (error) {
    if (error instanceof ImportRequestError) throw error;
    throw new ImportRequestError("엑셀 원본이나 판매·구매 시트 구성을 확인해 주세요.");
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) return reply("같은 사이트에서 다시 시도해 주세요.", 403);
  const scope = await getRequestAuthScope(request);
  if (!scope.ok || !scope.companyId) return reply("로그인이 필요합니다.", 401);
  const { companyId } = scope;
  if (!erpFileIngestEnabled(companyId)) {
    return reply("사용할 수 없는 기능입니다.", 404);
  }
  const canSell = scopeHasCapability(scope, "manage_customers");
  const canBuy = scopeHasCapability(scope, "manage_sales")
    && (!scope.customerSession || canManagePriceSheets(scope.customerSession));
  if (!canSell && !canBuy) return reply("ERP 파일을 가져올 권한이 없습니다.", 403);

  try {
    if (Number(request.headers.get("content-length")) > maxFileBytes + 65_536) throw new ImportRequestError("파일 크기 제한을 초과했습니다.", 413);
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    const expectedKind = form?.get("kind");
    const date = form?.get("date");
    if (!(file instanceof File) || !/\.xlsx?$/i.test(file.name) || !file.size || file.name.length > 255
      || (expectedKind !== "sales" && expectedKind !== "purchase") || !validDate(date)) {
      throw new ImportRequestError("엑셀 파일·종류·날짜를 확인해 주세요.");
    }
    if (file.size > maxFileBytes) throw new ImportRequestError("파일 크기 제한을 초과했습니다.", 413);
    if (expectedKind === "sales" ? !canSell : !canBuy) throw new ImportRequestError("이 파일을 가져올 권한이 없습니다.", 403);
    if (expectedKind === "sales" ? !isFeatureEnabled("DELIVERY_ROUTE_IMPORT", companyId)
      : !priceSheetsEnabled() || !isFeatureEnabled("PRICING", companyId)) {
      throw new ImportRequestError("사용할 수 없는 기능입니다.", 404);
    }
    const driver = form?.get("driverName");
    const driverName = typeof driver === "string" ? driver.trim() : "";
    if (expectedKind === "sales" && (!driverName || driverName.length > 120)) throw new ImportRequestError("확정할 배송 담당자를 지정해 주세요.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { kind, sheet } = readWorkbook(bytes);
    if (kind !== expectedKind) throw new ImportRequestError("선택한 종류와 원본 시트가 다릅니다.");

    const deliveryRequest = (method: string, body: unknown) => {
      const headers = new Headers(request.headers);
      headers.delete("content-length");
      headers.set("content-type", "application/json");
      return new NextRequest(new URL("/api/routes/delivery-import", request.url), {
        method, headers, body: JSON.stringify(body),
      });
    };
    const updateHistory = async (id: string, body: object) => {
      const company = encodeURIComponent(companyId);
      const rows = await supabaseRequest<Array<{ id: string }>>(
        `erp_import_executions?company_id=eq.${company}&id=eq.${encodeURIComponent(id)}&result=eq.claimed`,
        { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(body) },
      );
      if (rows.length !== 1) throw new Error("erp_import_history_update_failed");
    };
    const masterHolds: { rowNumber: number; reason: string }[] = [];
    const result = await ingestErpFile({ companyId, source: "manual", bytes, sheets: [sheet], expectedKind }, {
      async claim(input) {
        const [row] = await supabaseRequest<Array<{ id: string; claimed: boolean }>>("rpc/claim_erp_import_execution_v1", {
          method: "POST",
          body: JSON.stringify({ p_company_id: input.companyId, p_source: input.source,
            p_file_kind: input.kind, p_file_sha256: input.fileHash }),
        });
        if (!row?.id || typeof row.claimed !== "boolean") throw new Error("erp_import_claim_failed");
        return row;
      },
      async runSales({ fileHash }) {
        const preview = await previewDeliveryImport(deliveryRequest("POST", {
          deliveryDate: date, runId: fileHash, sheet: sheet.rows, source: "manual",
        }));
        if (!preview) throw new Error("erp_sales_preview_failed");
        if (!preview.ok) {
          if (preview.status === 400) throw new ImportRequestError("판매 파일의 원본 행과 배송일을 확인해 주세요.");
          throw new Error("erp_sales_preview_failed");
        }
        const { items } = await preview.json() as { items: PreviewItem[] };
        if (!items.length || items.some(item => item.status !== "matched" || !item.routeRow || !item.candidates[0]?.address)) {
          throw new ImportRequestError("코스 업로드에서 매장 연결과 주소를 확인한 뒤 다시 시도해 주세요.", 422);
        }
        const rows = items.map(item => ({
          ...item.routeRow!, matchKey: item.key, matchMethod: item.method, raw: item.row, rowNumber: item.index,
        }));
        const saved = await confirmDeliveryImport(deliveryRequest("PUT", {
          deliveryDate: date, filename: file.name, fileHash, rows,
          confirmations: [{ driverName, customerIds: Array.from(new Set(rows.map(row => row.customerId))) }],
        }));
        if (!saved) throw new Error("erp_sales_confirm_failed");
        if (!saved.ok) {
          if (saved.status === 400 || saved.status === 403) throw new ImportRequestError("코스 담당자와 매장 연결을 확인해 주세요.", saved.status);
          throw new Error("erp_sales_confirm_failed");
        }
        const { rows: rowCount, changeCount } = await saved.json() as { rows: number; changeCount: number };
        return { rowCount, targetDates: [date], reviewCount: changeCount };
      },
      async runPurchase() {
        const result = await importPurchaseFile(purchaseFileRepository, {
          companyId, masterFirst: purchaseMasterFirst(companyId), kind: "purchase", matrix: sheet.rows, receiptDate: date,
          today: kstToday(), fileName: file.name, actor: scope.customerSession?.name || scope.adminSession?.name || "운영자",
        });
        masterHolds.push(...(result.masterHolds ?? []));
        return { rowCount: result.receiptCount, targetDates: result.targetDates,
          reviewCount: result.reviewRows.length + result.returnRows.length, purchaseCandidates: result.candidates };
      },
      complete: (id, result) => updateHistory(id, {
        result: result.reviewCount ? "needs_review" : "processed", row_count: result.rowCount,
        review_count: result.reviewCount, target_dates: result.targetDates, purchase_candidates: result.purchaseCandidates,
      }),
      fail: id => updateHistory(id, { result: "failed" }),
    });
    return NextResponse.json(masterHolds.length ? { ...result, masterHolds } : result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ImportRequestError) return reply(error.message, error.status);
    return reply("파일 처리를 완료하지 못했습니다. 실행 이력을 확인해 주세요.", 503);
  }
}
