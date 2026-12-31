import "server-only";
import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { type getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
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
  // 공개 QR은 회사 id를 모른다: 없으면 참여 번호로 대상사를 찾는다. 주어진 경우 일치 여부는 DB 함수가 다시 확인한다.
  const target = input.targetCompanyId ?? (await supabaseRequest<{ company_id: string }[]>(
    `partner_memberships?select=company_id&id=eq.${encodeURIComponent(input.membershipId)}&status=eq.active&limit=1`))[0]?.company_id;
  if (!target || !enabled(target)) return unavailable();
  const code = typeof body.companyCode === "string" ? body.companyCode.trim() : "";
  const slug = normalizeCompanySalesSlug(body.slug);
  if (!!code === !!slug) return unavailable();
  const source = slug ? await companyIdBySalesSlug(slug) : companySalesLinkId(code);
  if (!source || !enabled(source) || source === target) return unavailable();
  // 전용 값이 없으면 이미 운영에 있는 매장 문의 비밀값을 씁니다. 입력 앞에 "partner-store:"를 붙여 용도를 분리합니다.
  // 주의: 이 값을 바꾸면 같은 매장이 다른 키가 되어 연락 거부 차단이 이어지지 않습니다.
  const secret = process.env.PARTNER_STORE_KEY_SECRET || process.env.STORE_INQUIRY_RATE_LIMIT_SECRET;
  if (!secret || secret.length < 32) return unavailable();
  const phone = storeInquiryPhone(body.phone);
  const created = await rpc<string | null>("request_partner_referral", {
    p_source: source, p_target: target, p_membership: input.membershipId,
    p_region: input.region, p_store_name: input.storeName,
    p_store_key: createHmac("sha256", secret).update("partner-store:" + phone).digest("hex"),
    p_phone: phone, p_consent: true, p_policy: partnerConsentVersion, p_key: input.idempotencyKey,
  });
  if (created) await notifyStoreInquiryStaff(target, created, "partner").catch(() => undefined);
  // A public QR must not disclose previous requests or refusals.
  return NextResponse.json({ ok: true }, { status: 202 });
}

export async function referralInbox(scope: Awaited<ReturnType<typeof getRequestAuthScope>>, edit?: Record<string, unknown>) {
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
  const columns = "id,store_name,contact_phone,source_company_id,target_company_id,category,region,consent_at,status,due_at,assignee,updated_at,relationship_ended_at,end_reason,refused_at";
  const referrals = await supabaseRequest<Array<{source_company_id: string; target_company_id: string; status: string; contact_phone: string | null}>>(
    `partner_referrals?select=${columns}&target_company_id=eq.${company}&order=due_at.asc,id.asc&limit=100`
  );
  // 연락처는 대상사가 '수락'한 뒤에만 보여 준다(접수 단계에서 전화번호를 퍼뜨리지 않음).
  const open = new Set(["accepted", "contacted", "quoted", "first_trade"]);
  return NextResponse.json({ enabled: true, referrals: referrals.filter(row =>
    row.target_company_id === company && enabled(row.source_company_id))
    .map(row => ({ ...row, contact_phone: open.has(row.status) ? row.contact_phone : null })) }, { headers: { "Cache-Control": "no-store" } });
}

export async function referralResponse(run: () => Promise<NextResponse>) {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Error && /schema cache|PGRST20[25]|42P01|42883|does not exist/i.test(error.message)) return unavailable();
    return NextResponse.json({ message: "상담 요청을 확인해 주세요." }, { status: 400 });
  }
}
