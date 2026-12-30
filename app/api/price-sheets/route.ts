import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope, scopeHasCapability } from "../../../lib/auth";
import { canManagePriceSheets } from "../../../domains/pricing/access";
import { priceSheetsEnabled } from "../../../lib/pricing/feature";
import { isFeatureEnabled } from "../../../lib/feature-flags";
import { managePriceSheets, parseBulkCommand, type PricingCommand } from "../../../application/pricing/manage-price-sheets";
import { runLimited } from "../../../lib/run-limited";
import { productSoldOutEnabled, readSoldOutProductIds } from "../../../lib/pricing/product-sold-out";
import { priceSheetRepository } from "../../../lib/pricing/price-sheet-repository";
export const dynamic = "force-dynamic";
const pricing = managePriceSheets(priceSheetRepository);
async function handle(request: NextRequest, write: boolean) {
  if (!priceSheetsEnabled()) return NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404 });
  const scope = await getRequestAuthScope(request, request.nextUrl.searchParams.get("companyId") || undefined);
  if (!scope.ok) return NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 });
  if (!scope.companyId || !isFeatureEnabled("PRICING", scope.companyId)) return NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404 });
  if (!scopeHasCapability(scope, "manage_sales")) return NextResponse.json({ message: "마진 설정 권한이 없습니다." }, { status: 403 });
  if (scope.customerSession && !canManagePriceSheets(scope.customerSession)) return NextResponse.json({ message: "대표·관리자 권한이 필요합니다." }, { status: 403 });
  try {
    const page = Number(request.nextUrl.searchParams.get("page") || 1);
    const search = (request.nextUrl.searchParams.get("q") || "").trim();
    if (!Number.isInteger(page) || page < 1 || page > 100000 || search.length > 100) return NextResponse.json({ message: "검색 조건을 확인해 주세요." }, { status: 400 });
    if (write) {
      const command: unknown = await request.json();
      let bulk;
      try { bulk = parseBulkCommand(command); } catch (cause) { return NextResponse.json({ message: cause instanceof Error ? cause.message : "요청을 확인해 주세요." }, { status: 400 }); }
      if (bulk) {
        await pricing.bulk(scope.companyId, bulk, (items, task) => runLimited(items, 4, (id) => task(id)));
        return NextResponse.json(await pricing.read(scope.companyId, { search, page }), { headers: { "Cache-Control": "no-store" } });
      }
      if (!command || typeof command !== "object" || !("action" in command) || !["group", "category", "defaults", "item-margin", "assign", "direct", "recalculate", "restore"].includes(String(command.action))) return NextResponse.json({ message: "요청을 확인해 주세요." }, { status: 400 });
      await pricing.execute(scope.companyId, command as PricingCommand);
    }
    const state = await pricing.read(scope.companyId, { search, page });
    if (!write && request.nextUrl.searchParams.get("reviewStock") === "1") {
      const enabled = productSoldOutEnabled(scope.companyId);
      const soldOutIds = enabled ? Array.from(await readSoldOutProductIds(scope.companyId, state.items.map(item => item.id))) : [];
      return NextResponse.json({ ...state, soldOutIds, stockEnabled: enabled }, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json(state, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Pricing P0 request failed", error);
    return NextResponse.json({ message: "가격표 처리에 실패했습니다. 입력값을 확인하고 새로고침 후 다시 시도해 주세요." }, { status: write ? 409 : 500 });
  }
}
export const GET = (request: NextRequest) => handle(request, false);
export const POST = (request: NextRequest) => handle(request, true);
