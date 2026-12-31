import "server-only";

import { createHmac } from "crypto";
import { sendNotification } from "web-push";
import { matchSignupLead, type SignupLeadCandidate } from "@/domains/lead/signup-lead-match";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { companySalesLinkId } from "@/domains/pricing/company-sales-link";
import { companyIdBySalesSlug } from "@/lib/pricing/company-sales-link";
import { supabaseRequest } from "@/lib/store";
import { getStaffAccessState } from "@/lib/store/07-staff-access";
import { storeInquiryEnabled } from "@/lib/store-inquiry-feature";
import { validPushEndpoint, validPushKeys } from "@/lib/order-push";

const preferredTimes = ["morning", "break", "evening", "anytime"] as const;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type PreferredTime = (typeof preferredTimes)[number];

type InquiryInput = {
  companyCode?: unknown;
  consent?: unknown;
  interest?: unknown;
  phone?: unknown;
  preferredTime?: unknown;
  slug?: unknown;
  sourceCode?: unknown;
  storeName?: unknown;
};

type InquiryRow = {
  consent_at: string;
  created_at: string;
  id: string;
  interest: string | null;
  phone: string;
  preferred_time: PreferredTime | null;
  source_code: string | null;
  status: string;
  store_name: string;
};

type LeadCandidateRow = {
  address: string | null;
  business_name: string;
  business_number: string | null;
  company_id: string;
  id: string;
  latitude: number | null;
  longitude: number | null;
  merged_into_lead_id: string | null;
  phone: string | null;
};

const inquiryStatuses = ["contacted", "closed"] as const;
type InquiryStatus = (typeof inquiryStatuses)[number];

export class StoreInquiryError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function resolveStoreInquiryCompany(input: InquiryInput) {
  const code = typeof input.companyCode === "string" ? input.companyCode.trim() : "";
  const slug = typeof input.slug === "string" ? input.slug.trim() : "";
  if (Boolean(code) === Boolean(slug)) throw new StoreInquiryError("회사 링크를 확인해 주세요.", 400);
  const companyId = code ? companySalesLinkId(code) : await companyIdBySalesSlug(slug);
  if (!companyId || !storeInquiryEnabled(companyId)) throw new StoreInquiryError("준비 중인 기능입니다.", 404);
  return companyId;
}

function text(value: unknown, max: number, required = false) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if ((required && !normalized) || normalized.length > max || /[\u0000-\u001f\u007f]/.test(normalized)) {
    throw new StoreInquiryError("입력 내용을 확인해 주세요.", 400);
  }
  return normalized || null;
}

export function storeInquiryPhone(value: unknown) {
  const normalized = String(value ?? "").replace(/\D/g, "");
  if (!/^01[016789]\d{7,8}$/.test(normalized)) throw new StoreInquiryError("휴대폰 번호를 확인해 주세요.", 400);
  return normalized;
}

function hash(value: string) {
  const secret = process.env.STORE_INQUIRY_RATE_LIMIT_SECRET;
  if (!secret || secret.length < 32) throw new StoreInquiryError("문의 접수를 준비 중입니다.", 503);
  return createHmac("sha256", secret).update(value).digest("hex");
}

export async function createStoreInquiry(input: InquiryInput, deviceId: string) {
  if (input.consent !== true) throw new StoreInquiryError("개인정보 수집 동의가 필요합니다.", 400);
  const companyId = await resolveStoreInquiryCompany(input);
  const normalizedPhone = storeInquiryPhone(input.phone);
  const interest = text(input.interest, 200);
  const storeName = text(input.storeName, 80, true)!;
  const preferredTime = input.preferredTime == null || input.preferredTime === ""
    ? null
    : preferredTimes.includes(input.preferredTime as PreferredTime) ? input.preferredTime as PreferredTime : null;
  if (input.preferredTime && !preferredTime) throw new StoreInquiryError("연락받을 시간을 확인해 주세요.", 400);
  try {
    const [created] = await supabaseRequest<Array<{ id: string }>>("rpc/create_store_inquiry_v1", {
      method: "POST",
      body: JSON.stringify({
        p_company: companyId,
        p_consent: true,
        p_device_hash: hash(`device:${deviceId}`),
        p_interest: interest,
        p_phone: normalizedPhone,
        p_phone_hash: hash(`phone:${normalizedPhone}`),
        p_preferred_time: preferredTime,
        p_source_code: text(input.sourceCode, 100),
        p_store_name: storeName,
      }),
    });
    if (!created?.id) throw new Error("store_inquiry_not_created");
    await linkStoreInquiryLead(companyId, { interest, phone: normalizedPhone, preferredTime, storeName }).catch(() => undefined);
    return { companyId, id: created.id };
  } catch (error) {
    if (error instanceof Error && error.message.includes("store_inquiry_rate_limited")) {
      throw new StoreInquiryError("잠시 후 다시 문의해 주세요.", 429);
    }
    throw error;
  }
}

export async function linkStoreInquiryLead(companyId: string, inquiry: {
  interest: string | null; phone: string; preferredTime: PreferredTime | null; storeName: string;
}) {
  const rows = await listStoreInquiryLeadCandidates(companyId);
  const match = matchSignupLead({ businessName: inquiry.storeName, companyId, phone: inquiry.phone }, leadCandidates(rows));
  if (match.kind !== "matched") return match;
  const time = inquiry.preferredTime ? `연락 시간: ${inquiry.preferredTime}` : "연락 시간: 미지정";
  const interest = inquiry.interest ? ` · 관심: ${inquiry.interest}` : "";
  await supabaseRequest("lead_actions", {
    method: "POST", headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      action_type: "qr_inquiry", actor_name: "공개 QR", company_id: companyId,
      lead_id: match.candidateIds[0], memo: `${time}${interest}`, result: "QR 문의",
    }),
  });
  return match;
}

async function listStoreInquiryLeadCandidates(companyId: string) {
  const rows: LeadCandidateRow[] = [];
  const pageSize = 1000;
  let complete = false;
  for (let offset = 0; offset < 50_000; offset += pageSize) {
    const page = await supabaseRequest<LeadCandidateRow[]>(
      `business_permit_leads?select=id,company_id,business_name,business_number,address,phone,latitude,longitude,merged_into_lead_id&company_id=eq.${encodeURIComponent(companyId)}&merged_into_lead_id=is.null&limit=${pageSize}&offset=${offset}`
    );
    rows.push(...page);
    if (page.length < pageSize) { complete = true; break; }
  }
  if (!complete) throw new Error("store_inquiry_lead_candidates_incomplete");
  return rows;
}

function leadCandidates(rows: LeadCandidateRow[]): SignupLeadCandidate[] {
  return rows.map((row) => ({
    address: row.address, businessName: row.business_name, businessNumber: row.business_number,
    companyId: row.company_id, id: row.id, latitude: row.latitude == null ? null : Number(row.latitude),
    longitude: row.longitude == null ? null : Number(row.longitude), mergedIntoLeadId: row.merged_into_lead_id, phone: row.phone,
  }));
}

export function maskInquiryPhone(value: string) {
  return value.length >= 8 ? `${value.slice(0, 3)}-****-${value.slice(-4)}` : "번호 확인 필요";
}

export async function inquiryHistory(companyId: string, id: string) {
  if (!storeInquiryEnabled(companyId) || !uuid.test(id)) throw new StoreInquiryError("문의를 찾을 수 없습니다.", 404);
  const [row] = await supabaseRequest<{ created_at: string }[]>(
    `store_inquiries?select=created_at&company_id=eq.${encodeURIComponent(companyId)}&id=eq.${encodeURIComponent(id)}&limit=1`
  );
  if (!row) throw new StoreInquiryError("문의를 찾을 수 없습니다.", 404);
  const changes = await supabaseRequest<{ created_at: string; metadata: { actorName?: string; afterStatus?: string } }[]>(
    `admin_audit_logs?select=created_at,metadata&company_id=eq.${encodeURIComponent(companyId)}&target_type=eq.store_inquiry&target_id=eq.${encodeURIComponent(id)}&action=eq.store_inquiry_status_changed&metadata->>changed=eq.true&order=created_at.asc,id.asc`
  );
  return [{ at: row.created_at, actor: "매장", status: "new" }, ...changes.map(event => ({
    at: event.created_at, actor: event.metadata.actorName || "담당자", status: event.metadata.afterStatus,
  })).filter(event => event.status === "contacted" || event.status === "closed")];
}

export async function listStoreInquiries(companyId: string, inbox = false) {
  if (!storeInquiryEnabled(companyId)) throw new StoreInquiryError("준비 중인 기능입니다.", 404);
  const rows = await supabaseRequest<InquiryRow[]>(
    `store_inquiries?select=id,store_name,phone,preferred_time,interest,source_code,status,consent_at,created_at&company_id=eq.${encodeURIComponent(companyId)}&order=created_at.desc&limit=100`
  );
  if (!rows.length) return [];
  const leads = await listStoreInquiryLeadCandidates(companyId);
  const candidates = leadCandidates(leads);
  const names = new Map(leads.map((lead) => [lead.id, lead.business_name]));
  return rows.map(({ phone: rawPhone, ...row }) => {
    const match = matchSignupLead({ businessName: row.store_name, companyId, phone: rawPhone }, candidates);
    const leadId = match.kind === "matched" ? match.candidateIds[0] : null;
    return { ...row, leadId, leadName: leadId ? names.get(leadId) ?? null : null,
      // 12/28 대표: 직원(manage_sales) 목록에는 번호를 그대로 보여 준다 — 버튼 없이 바로 연락.
      phone: inbox ? undefined : rawPhone, phoneMasked: maskInquiryPhone(rawPhone), sourceStaffName: null };
  });
}

export async function getStoreInquiryPhone(companyId: string, inquiryId: string) {
  if (!storeInquiryEnabled(companyId)) throw new StoreInquiryError("준비 중인 기능입니다.", 404);
  if (!uuid.test(inquiryId)) throw new StoreInquiryError("문의를 찾을 수 없습니다.", 404);
  const rows = await supabaseRequest<Array<{ phone: string }>>(
    `store_inquiries?select=phone&company_id=eq.${encodeURIComponent(companyId)}&id=eq.${encodeURIComponent(inquiryId)}&limit=1`
  );
  if (!rows[0]) throw new StoreInquiryError("문의를 찾을 수 없습니다.", 404);
  return rows[0].phone;
}

export async function updateStoreInquiryStatus(companyId: string, inquiryId: string, status: unknown, actor: { name: string; userId?: string }) {
  if (!storeInquiryEnabled(companyId)) throw new StoreInquiryError("준비 중인 기능입니다.", 404);
  if (!uuid.test(inquiryId)) throw new StoreInquiryError("문의를 찾을 수 없습니다.", 404);
  if (!inquiryStatuses.includes(status as InquiryStatus)) throw new StoreInquiryError("문의 상태를 확인해 주세요.", 400);
  const [updated] = await supabaseRequest<Array<{ status: InquiryStatus }>>("rpc/update_store_inquiry_status_v1", {
    method: "POST",
    body: JSON.stringify({
      p_actor_name: actor.name.slice(0, 100), p_actor_user: actor.userId || null,
      p_company: companyId, p_inquiry: inquiryId, p_status: status,
    }),
  });
  if (!updated) throw new StoreInquiryError("문의를 찾을 수 없습니다.", 404);
  return updated;
}

type Member = { role: string; user_id: string; app_users: { status: string } | null };
type Subscription = { auth: string; endpoint: string; id: string; p256dh: string };

export async function notifyStoreInquiryStaff(companyId: string, inquiryId: string, kind: "inquiry" | "partner" = "inquiry") {
  const publicKey = process.env.ORDER_PUSH_VAPID_PUBLIC_KEY;
  const privateKey = process.env.ORDER_PUSH_VAPID_PRIVATE_KEY;
  const subject = process.env.ORDER_PUSH_VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return;

  const members = await supabaseRequest<Member[]>(
    `company_members?select=user_id,role,app_users(status)&company_id=eq.${encodeURIComponent(companyId)}&status=eq.active`
  );
  const permissionsOn = process.env.ROLE_PERMISSIONS_ENABLED === "true";
  const allowed = (await Promise.all(members.map(async (member) => {
    if (member.app_users?.status !== "active") return null;
    const access = await getStaffAccessState({ companyId, userId: member.user_id });
    const legacy = ["owner", "manager", "sales"].includes(member.role);
    return access.active && gateByPermission(access, "sales_leads_map", legacy, permissionsOn) ? member.user_id : null;
  }))).filter((userId): userId is string => Boolean(userId));

  await supabaseRequest("company_notifications?on_conflict=company_id,idempotency_key", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify({
      after_values: kind === "partner" ? { referral_id: inquiryId } : { inquiry_id: inquiryId }, company_id: companyId,
      idempotency_key: `${kind === "partner" ? "partner-referral" : "store-inquiry"}:${inquiryId}`, notification_type: "store_inquiry",
    }),
  }).catch(() => undefined);

  await Promise.all(allowed.map(async (userId) => {
    const subscriptions = await supabaseRequest<Subscription[]>(
      `order_push_subscriptions?select=id,endpoint,p256dh,auth&company_id=eq.${encodeURIComponent(companyId)}&user_id=eq.${encodeURIComponent(userId)}&enabled=eq.true`
    ).catch(() => []);
    await Promise.all(subscriptions.map(async (subscription) => {
      if (!validPushEndpoint(subscription.endpoint) || !validPushKeys(subscription)) return;
      try {
        await sendNotification(
          { endpoint: subscription.endpoint, keys: { auth: subscription.auth, p256dh: subscription.p256dh } },
          JSON.stringify({ body: "연락을 요청한 매장이 있습니다.", tag: `store-inquiry-${inquiryId}`, title: "MAJU 새 상담 문의", url: kind === "partner" ? "/partner-referrals" : "/leads" }),
          { TTL: 300, timeout: 5000, urgency: "high", vapidDetails: { privateKey, publicKey, subject } }
        );
      } catch (error) {
        const status = error && typeof error === "object" && "statusCode" in error ? error.statusCode : undefined;
        if ([404, 410].includes(Number(status))) {
          await supabaseRequest(`order_push_subscriptions?company_id=eq.${encodeURIComponent(companyId)}&id=eq.${encodeURIComponent(subscription.id)}`, { method: "DELETE" }).catch(() => undefined);
        }
      }
    }));
  }));
}
