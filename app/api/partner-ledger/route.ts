import { readReceivables, receivablesEnabled } from "@/lib/partner-ledger-receivables";
import { NextRequest, NextResponse } from "next/server";
import { isIsoDate } from "@/domains/shared/kst-date";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { getPartnerLedger, recordPartnerPayment, reversePartnerPayment } from "@/lib/business-documents";
import { listAllocatableDocuments } from "@/lib/partner-payment-allocations";
import { isFeatureEnabled } from "@/lib/feature-flags";
export const dynamic = "force-dynamic";
function allowed(scope: Awaited<ReturnType<typeof getRequestAuthScope>>) {
  return scope.ok && gateByPermission(scope.customerSession, "vouchers_money", scopeHasCapability(scope, "manage_sales"), process.env.ROLE_PERMISSIONS_ENABLED === "true");
}
export async function GET(request: NextRequest) {
  const scope = await getRequestAuthScope(request); if (!scope.ok) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  if (!allowed(scope)) return NextResponse.json({ message: "원장을 조회할 권한이 없습니다." }, { status: 403 });
  const s = request.nextUrl.searchParams; const partnerType = s.get("partnerType") as "customer" | "supplier";
  const summary = s.get("view") === "receivables";
  if (!summary && (!s.get("partnerId") || !["customer", "supplier"].includes(partnerType))) return NextResponse.json({ message: "거래처를 선택해 주세요." }, { status: 400 });
  const dateFrom = s.get("dateFrom") || "2000-01-01";
  const dateTo = s.get("dateTo") || "2099-12-31";
  if (!isIsoDate(dateFrom) || !isIsoDate(dateTo) || dateFrom < "0001-01-01" || dateTo < "0001-01-01" || dateFrom > dateTo) {
    return NextResponse.json({ message: "원장 조회 기간을 확인해 주세요. 시작일은 종료일보다 늦을 수 없습니다." }, { status: 400 });
  }
  try {
    if (summary) {
      if (!receivablesEnabled(scope.companyId)) return NextResponse.json({}, { status: 404 });
      return NextResponse.json({ rows: await readReceivables(scope.companyId!, dateFrom, dateTo) });
    }
    const paymentEnabled = isFeatureEnabled("PARTNER_PAYMENTS", scope.companyId);
    const paymentAllocationEnabled = paymentEnabled && isFeatureEnabled("PARTNER_PAYMENT_ALLOCATION", scope.companyId);
    const [ledger, documents] = await Promise.all([
      getPartnerLedger(scope.companyId!, { partnerType, partnerId: s.get("partnerId")!, dateFrom, dateTo }, paymentAllocationEnabled),
      paymentAllocationEnabled ? listAllocatableDocuments(scope.companyId!, partnerType, s.get("partnerId")!) : Promise.resolve([]),
    ]);
    const allocationSwitch = partnerType === "customer" ? process.env.ERP_RECEIPT_ENABLED : process.env.ERP_SUPPLIER_PAYMENT_ENABLED;
    const documentPaymentEnabled = paymentAllocationEnabled && allocationSwitch === "true" && !!scope.companyId
      && scope.companyId === process.env.FEATURE_PROFILE_REFERENCE_COMPANY_ID;
    return NextResponse.json({ ...ledger, documents, paymentEnabled, paymentAllocationEnabled, documentPaymentEnabled });
  }
  catch (e) { return NextResponse.json({ message: e instanceof Error ? e.message : "원장을 불러오지 못했습니다." }, { status: 500 }); }
}
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as { action?: "record" | "reverse"; companyId?: string; partnerType: "customer" | "supplier"; partnerId: string; entryDate: string; amount: number; paymentMethod: "cash" | "bank" | "card"; documentId?: string; entryId?: string; memo?: string; reason?: string; idempotencyKey: string } | null;
  const scope = await getRequestAuthScope(request, body?.companyId); if (!scope.ok) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  if (!allowed(scope)) return NextResponse.json({ message: "입금·지급을 등록할 권한이 없습니다." }, { status: 403 });
  if (!isFeatureEnabled("PARTNER_PAYMENTS", scope.companyId)) return NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404 });
  if (!body || !body.idempotencyKey?.trim()) return NextResponse.json({ message: "입금·지급 정보와 재시도 키를 확인해 주세요." }, { status: 400 });
  if (body.documentId && !isFeatureEnabled("PARTNER_PAYMENT_ALLOCATION", scope.companyId)) return NextResponse.json({ message: "전표 배분 기능을 사용할 수 없습니다." }, { status: 404 });
  const actor = { userId: scope.customerSession?.userId, name: scope.customerSession?.name || scope.adminSession?.name || "운영자" };
  try {
    if (body.action === "reverse") return NextResponse.json({ entry: await reversePartnerPayment(scope.companyId!, body.entryId || "", body.reason || "", body.idempotencyKey, actor) });
    return NextResponse.json({ entry: await recordPartnerPayment(scope.companyId!, body, actor) });
  }
  catch (e) { return NextResponse.json({ message: e instanceof Error ? e.message : "입금·지급을 등록하지 못했습니다." }, { status: 400 }); }
}
