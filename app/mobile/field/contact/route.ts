import { NextRequest, NextResponse } from "next/server";
import { evaluateGeofence, geofenceAllowsSave } from "@/domains/field/geofence";
import { fieldContactHolidayDates, nextFieldContactFollowUp, type FieldHoliday, type MetPerson } from "@/domains/lead/follow-up-rule";
import { customerHasCapability, getCustomerOperationalName } from "@/lib/auth";
import { fieldRecordGuard, fieldRecordReply as reply, readSmallJson } from "@/lib/field-records/guard";
import { verifyUploadedMedia } from "@/lib/field-records/storage";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MATERIALS = ["flyer", "price_sheet", "quote", "sample", "card"];
const PEOPLE: MetPerson[] = ["representative", "keyman", "staff", "absent"];
type Media = { kind: "photo" | "business_card"; mimeType: string; path: string; size: number };
type Body = { leadId?: unknown; idempotencyKey?: unknown; capturedAt?: unknown; position?: { lat?: unknown; lng?: unknown; accuracyMeters?: unknown } | null;
  memo?: unknown; phone?: unknown; person?: unknown; materials?: unknown; media?: unknown };

export async function POST(request: NextRequest) {
  const auth = await fieldRecordGuard(request);
  if ("error" in auth) return auth.error;
  if (!isFeatureEnabled("FIELD_CONTACT_V1", auth.companyId)) return reply(404, "현장 컨택 기능이 아직 열리지 않았습니다.");
  if (!customerHasCapability(auth.session, "capture_field_updates")) return reply(403, "리드 기록 권한이 없습니다.");
  const body = await readSmallJson(request, 32 * 1024) as Body | null;
  const leadId = typeof body?.leadId === "string" ? body.leadId : "";
  const key = typeof body?.idempotencyKey === "string" ? body.idempotencyKey : "";
  const person = body?.person as MetPerson;
  const materials = body?.materials;
  const media = body?.media as Media[];
  const memo = typeof body?.memo === "string" ? body.memo.trim() : "";
  const phone = typeof body?.phone === "string" ? body.phone.replace(/[\s-]/g, "") : "";
  const capturedAt = typeof body?.capturedAt === "string" ? Date.parse(body.capturedAt) : Number.NaN;
  if (!UUID.test(leadId) || !/^[A-Za-z0-9_.:-]{8,120}$/.test(key) || !PEOPLE.includes(person) || !Array.isArray(materials)
    || materials.some((item) => typeof item !== "string" || !MATERIALS.includes(item)) || new Set(materials).size !== materials.length
    || memo.length > 500 || (phone && !/^010\d{8}$/.test(phone)) || !Number.isFinite(capturedAt)
    || capturedAt > Date.now() + 300_000 || capturedAt < Date.now() - 7 * 86_400_000
    || !Array.isArray(media) || media.length < 1 || media.length > 2
    || media[0]?.kind !== "photo" || (media.length === 2 && media[1]?.kind !== "business_card")) return reply(400, "컨택 기록 값을 확인해 주세요.");
  const position = body?.position;
  const lat = position?.lat == null ? null : Number(position.lat);
  const lng = position?.lng == null ? null : Number(position.lng);
  const accuracy = position?.accuracyMeters == null ? null : Number(position.accuracyMeters);
  if ((lat === null) !== (lng === null) || (lat !== null && accuracy === null)
    || (lat !== null && (!Number.isFinite(lat) || lat < -90 || lat > 90)) || (lng !== null && (!Number.isFinite(lng) || lng < -180 || lng > 180))
    || (accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100000))) return reply(400, "위치 값을 확인해 주세요.");
  try {
    const company = encodeURIComponent(auth.companyId);
    const [lead] = await supabaseRequest<Array<{ id: string; latitude: number | null; longitude: number | null }>>(
      `business_permit_leads?select=id,latitude,longitude&company_id=eq.${company}&id=eq.${encodeURIComponent(leadId)}&merged_into_lead_id=is.null&limit=1`);
    if (!lead) return reply(404, "대상 매장을 찾지 못했습니다.");
    if (auth.session.workspaceRole === "temporary") {
      const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      const assigned = await supabaseRequest<Array<{ id: string }>>(`delivery_route_stops?select=id&company_id=eq.${company}&route_date=eq.${today}&driver_member_id=eq.${encodeURIComponent(auth.session.companyMemberId ?? "")}&lead_id=eq.${encodeURIComponent(leadId)}&limit=1`);
      if (!assigned.length) return reply(403, "오늘 배정된 매장에만 기록할 수 있습니다.");
    }
    const geo = evaluateGeofence({ position: lat === null || lng === null ? null : { lat, lng, accuracyMeters: accuracy ?? undefined },
      store: lead.latitude == null || lead.longitude == null ? null : { lat: Number(lead.latitude), lng: Number(lead.longitude) } });
    if (!geofenceAllowsSave(geo)) return reply(403, "매장 반경 안에서 다시 시도해 주세요.");
    const files = media.map((item) => ({ kind: "photo" as const, mimeType: item.mimeType, path: item.path, size: item.size }));
    const verified = await verifyUploadedMedia(auth.companyId, key, files);
    if (!verified.ok) return reply(400, verified.message ?? "올린 사진을 확인해 주세요.");
    const holidayRows = await supabaseRequest<FieldHoliday[]>(`store_order_holidays?select=kind,weekday,month,day,holiday_date&company_id=eq.${company}&territory_id=is.null&limit=200`);
    const followUpAt = nextFieldContactFollowUp(new Date(capturedAt).toISOString(), person, materials.length > 0,
      fieldContactHolidayDates(holidayRows, new Date(capturedAt).toISOString()));
    const result = await supabaseRequest<{ followUpAt: string; id: string; phoneLast4?: string }>("rpc/create_field_contact_v1", { method: "POST", body: JSON.stringify({
      p_company_id: auth.companyId, p_actor_user_id: auth.session.userId, p_actor_member_id: auth.session.companyMemberId ?? null,
      p_actor_name: getCustomerOperationalName(auth.session), p_lead_id: leadId, p_idempotency_key: key,
      p_captured_at: new Date(capturedAt).toISOString(), p_latitude: lat, p_longitude: lng, p_accuracy_m: accuracy,
      p_memo: memo || null, p_phone: phone || null, p_person: person, p_materials: materials, p_follow_up_at: followUpAt,
      p_media: media.map((item) => ({ kind: item.kind, mime_type: item.mimeType, size_bytes: item.size, storage_path: item.path }))
    }) });
    return NextResponse.json({ id: result.id, followUpAt: result.followUpAt, phoneLast4: result.phoneLast4 || undefined }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return reply(503, "현장 컨택을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}
