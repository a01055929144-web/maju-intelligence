import { FieldTargetPicker } from "./field-target-picker";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FieldRecordPanel } from "@/components/field-record-panel";
import { ContactEntryPanel } from "./contact-entry-panel";
import { VisitHistory } from "./visit-history";
import { MobileLocationReporter } from "@/components/mobile-location-reporter";
import { customerHasCapability, getCustomerSession } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";
import { type FieldHoliday } from "@/domains/lead/follow-up-rule";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 기사·영업·알바 공통 [현장 기록] 화면. 기능 플래그(FIELD_RECORDS, 기본 OFF + 회사 allowlist)가 꺼져 있으면 404. */
export default async function MobileFieldPage({ searchParams }: { searchParams?: Promise<{ pick?: string; customerId?: string; leadId?: string; name?: string }> }) {
  const session = await getCustomerSession();
  if (!session?.userId) redirect("/mobile/join");
  if (!isFeatureEnabled("FIELD_RECORDS", session.companyId)) notFound();
  const params = (await searchParams) ?? {};
  const customerId = params.customerId && UUID.test(params.customerId) ? params.customerId : undefined;
  const leadId = params.leadId && UUID.test(params.leadId) ? params.leadId : undefined;
  const contactEnabled = isFeatureEnabled("FIELD_CONTACT_V1", session.companyId) && customerHasCapability(session, "capture_field_updates");
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const assigned = contactEnabled && leadId && session.workspaceRole === "temporary" ? await supabaseRequest<Array<{ id: string }>>(
    `delivery_route_stops?select=id&company_id=eq.${encodeURIComponent(session.companyId)}&route_date=eq.${today}&driver_member_id=eq.${encodeURIComponent(session.companyMemberId ?? "")}&lead_id=eq.${encodeURIComponent(leadId)}&limit=1`
  ).catch(() => []) : null;
  const [lead] = contactEnabled && leadId && (assigned === null || assigned.length > 0) ? await supabaseRequest<Array<{ business_name: string; latitude: number | null; longitude: number | null }>>(
    `business_permit_leads?select=business_name,latitude,longitude&company_id=eq.${encodeURIComponent(session.companyId)}&id=eq.${encodeURIComponent(leadId)}&merged_into_lead_id=is.null&limit=1`
  ).catch(() => []) : [];
  if (!customerId && !leadId && session.companyMemberId && params.pick === "1") {
    const company = encodeURIComponent(session.companyId);
    const stops = await supabaseRequest<Array<{ customer_id: string | null; lead_id: string | null }>>(
      `delivery_route_stops?select=customer_id,lead_id&company_id=eq.${company}&route_date=eq.${today}&driver_member_id=eq.${encodeURIComponent(session.companyMemberId)}&order=stop_order.asc`
    ).catch(() => null);
    const ids = Array.from(new Set(stops?.map(stop => contactEnabled ? stop.lead_id : stop.customer_id).filter((id): id is string => !!id && UUID.test(id))));
    const targets = ids.length ? await supabaseRequest<Array<{id: string; name: string}>>(
      `${contactEnabled ? "business_permit_leads?select=id,name:business_name&merged_into_lead_id=is.null" : "normalized_customers?select=id,name:customer_name"}&company_id=eq.${company}&id=in.(${ids.join(",")})`
    ).catch(() => null) : [];
    return <FieldTargetPicker leads={contactEnabled} targets={stops && targets ? targets : null} />;
  }
  const holidays = contactEnabled ? await supabaseRequest<FieldHoliday[]>(
    `store_order_holidays?select=kind,weekday,month,day,holiday_date&company_id=eq.${encodeURIComponent(session.companyId)}&territory_id=is.null&limit=200`
  ).catch(() => []) : [];
  return (
    <main className="mobile-shell mx-auto flex min-h-dvh max-w-md flex-col gap-3 p-3">
      <header className="flex items-center justify-between">
        <h1 className="text-base font-black">현장 기록</h1>
        <Link className="text-xs font-semibold underline" href="/mobile/sales">영업 화면</Link>
      </header>
      {!customerId && !leadId && session.companyMemberId && <Link className="mobile-secondary-action grid min-h-12 place-items-center rounded-md border font-semibold" prefetch={false} href="/mobile/field?pick=1">촬영 매장 선택</Link>}
      {/* 화면을 연 동안 위치를 보낸다(대표 결정). 같은 화면의 기록 위치와 지도 위치가 함께 쌓인다. */}
      {contactEnabled || isFeatureEnabled("MOBILE_SHELL_V2", session.companyId) ? null : <MobileLocationReporter autoStart />}
      {contactEnabled ? <ContactEntryPanel key={`${session.companyId}:${session.userId}:${leadId ?? ""}`} companyId={session.companyId} userId={session.userId} leadId={lead ? leadId : undefined} store={lead?.latitude != null && lead?.longitude != null ? { lat: Number(lead.latitude), lng: Number(lead.longitude) } : null} targetName={lead?.business_name} holidays={holidays} />
        : <FieldRecordPanel customerId={customerId} leadId={leadId} targetName={params.name?.slice(0, 40)} />}
      <VisitHistory customerId={contactEnabled ? undefined : customerId} leadId={leadId} />
    </main>
  );
}
