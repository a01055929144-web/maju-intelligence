import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope } from "@/lib/auth";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { priceSheetsEnabled } from "@/lib/pricing/feature";
import { validPurchaseColumns } from "@/lib/pricing/purchase-columns";
import { supabaseRequest } from "@/lib/store/00-core";
import type { PurchaseImportMapping } from "@/domains/pricing/purchase-import";

async function columns(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const companyId = params.get("companyId");
  const key = params.get("key");
  const count = Number(params.get("count"));
  if (!companyId || !key || !/^[a-f0-9]{64}$/.test(key) || !Number.isInteger(count) || count < 2 || count > 16384) {
    return NextResponse.json({ message: "열 구성을 확인해 주세요." }, { status: 400 });
  }
  const auth = await getRequestAuthScope(request, companyId);
  if (!auth.ok || auth.companyId !== companyId || !priceSheetsEnabled() || !isFeatureEnabled("PRICING", companyId)
    || (auth.customerSession && !canManagePriceSheets(auth.customerSession))) {
    return NextResponse.json({ message: "회사 매입 설정 권한이 필요합니다." }, { status: 403 });
  }
  const preset = { company_id: companyId, upload_type: "purchase-cost", preset_name: key };
  try {
    if (request.method === "PUT") {
      const mapping = await request.json().catch(() => null);
      if (!validPurchaseColumns(mapping, count)) return NextResponse.json({ message: "열 연결을 확인해 주세요." }, { status: 400 });
      await supabaseRequest("excel_mapping_presets?on_conflict=company_id,upload_type,preset_name", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({ ...preset, mapping, updated_at: new Date().toISOString() })
      });
      return NextResponse.json({ mapping });
    }
    const rows = await supabaseRequest<{ mapping: PurchaseImportMapping }[]>(
      `excel_mapping_presets?select=mapping&company_id=eq.${encodeURIComponent(companyId)}&upload_type=eq.purchase-cost&preset_name=eq.${key}&limit=1`
    );
    const mapping = rows[0]?.mapping;
    return NextResponse.json({ mapping: validPurchaseColumns(mapping, count) ? mapping : null }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ message: "회사별 열 설정을 처리하지 못했습니다." }, { status: 503 });
  }
}

export { columns as GET, columns as PUT };
