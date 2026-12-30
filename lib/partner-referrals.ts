import "server-only";
import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { companyFeatures, isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";
import { companySalesLinkId, normalizeCompanySalesSlug } from "@/domains/pricing/company-sales-link";
import { companyIdBySalesSlug } from "@/lib/pricing/company-sales-link";
import { isId } from "@/domains/pricing/document";
import { notifyStoreInquiryStaff, storeInquiryPhone } from "@/lib/store-inquiries";
import { partnerConsentVersion, referralAction, referralRequest } from "@/domains/partner/referral";

// D1 owns the switch. A checkout without D1 must also be off.
function enabled(company: string) {
  const feature = companyFeatures.find((name: string) => name === "PARTNER_NETWORK");
  return !!feature && isFeatureEnabled(feature, company);
}

export function unavailable() {
  return NextResponse.json({ enabled: false, referrals: [] }, { status: 404 });
}

async function rpc<T>(name: string, params: object) {
  return supabaseRequest<T>("rpc/" + name, { method: "POST", body: JSON.stringify(params) });
}

export async function requestReferral(body: Record<string, unknown>) {
  const input = referralRequest(body);
  if (!input) return NextResponse.json({ message: "대상과 연락 동의를 확인해 주세요." }, { status: 400 });
  if (!enabled(input.targetCompanyId)) return unavailable();
  const code = typeof body.companyCode === "string" ? body.companyCode.trim() : "";
  const slug = normalizeCompanySalesSlug(body.slug);
  if (!!code === !!slug) return unavailable();
  const source = code ? companySalesLinkId(code) : await companyIdBySalesSlug(slug!);
  if (!source || !enabled(source) || source === input.targetCompanyId) return unavailable();
  const secret = process.env.PARTNER_STORE_KEY_SECRET;
  if (!secret || secret.length < 32) return unavailable();
  const phone = storeInquiryPhone(body.phone);
  const created = await rpc<string | null>("request_partner_referral", {
    p_source: source, p_target: input.targetCompanyId, p_membership: input.membershipId,
    p_region: input.region, p_store_name: input.storeName,
    p_store_key: createHmac("sha256", secret).update("partner-store:" + phone).digest("hex"),
    p_phone: phone, p_consent: true, p_policy: partnerConsentVersion, p_key: input.idempotencyKey,
  });
  if (created) await notifyStoreInquiryStaff(input.targetCompanyId, created, "partner").catch(() => undefined);
  // A public QR must not disclose previous requests or refusals.
  return NextResponse.json({ ok: true }, { status: 202 });
}

export async function referralInbox(request: NextRequest, edit?: Record<string, unknown>) {
  const scope = await getRequestAuthScope(request);
  if (!scope.ok || !scopeHasCapability(scope, "manage_sales")) return unavailable();
  const company = scope.companyId;
  if (!isId(company) || !enabled(company)) return unavailable();
  const admin = scope.role === "admin";
  if (admin && scope.adminSession?.role !== "super_admin") return unavailable();
  if (edit) {
    const actor = scope.customerSession?.userId;
    if (admin || !isId(actor)) return unavailable();
    const action = referralAction(edit);
    if (!action) return NextResponse.json({ ok: false }, { status: 400 });
    const updated = await rpc<boolean>("update_partner_referral", { ...action, p_company: company, p_actor: actor });
    return NextResponse.json({ ok: updated }, { status: updated ? 200 : 409 });
  }
  const columns = "id,store_name,source_company_id,target_company_id,category,region,consent_at,status,due_at,assignee,updated_at,relationship_ended_at,end_reason,refused_at";
  const referrals = await supabaseRequest<Array<{source_company_id: string; target_company_id: string}>>(
    `partner_referrals?select=${columns}&target_company_id=eq.${company}&order=due_at.asc,id.asc&limit=100`
  );
  return NextResponse.json({ enabled: true, referrals: referrals.filter(row =>
    row.target_company_id === company && enabled(row.source_company_id)) }, { headers: { "Cache-Control": "no-store" } });
}

export async function referralResponse(run: () => Promise<NextResponse>) {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Error && /schema cache|PGRST20[25]|42P01|42883|does not exist/i.test(error.message)) return unavailable();
    return NextResponse.json({ message: "상담 요청을 확인해 주세요." }, { status: 400 });
  }
}
