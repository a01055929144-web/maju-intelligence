import { supabaseRequest } from "../store";
import { compareSignupWithLead, signupLeadPatch, SIGNUP_LEAD_FIELDS, type SignupLeadField, type SignupLeadValues } from "../../domains/lead/store-signup-profile";

const q = encodeURIComponent;

export type LeadStoreSignup = {
  signedUpAt: string;
  storeName: string;
  addressDetail: string;
  deliveryContactPhone: string;
  ordering: boolean;
  firstOrderAt: string | null;
  fields: SignupLeadField[];
};

type LeadRow = { id: string; matched_customer_id: string | null; representative_name: string | null; owner_mobile_phone: string | null; business_number: string | null; address: string | null };

async function readLead(companyId: string, leadId: string) {
  const rows = await supabaseRequest<LeadRow[]>(`business_permit_leads?company_id=eq.${q(companyId)}&id=eq.${q(leadId)}&merged_into_lead_id=is.null&select=id,matched_customer_id,representative_name,owner_mobile_phone,business_number,address&limit=1`);
  return rows[0] ?? null;
}

/** 리드에 연결된 카카오 가입 매장(활성 매장 계정)의 정보와 리드 칸 비교. 가입 매장이 없으면 null. */
export async function readLeadStoreSignup(companyId: string, leadId: string): Promise<LeadStoreSignup | null> {
  const lead = await readLead(companyId, leadId);
  if (!lead?.matched_customer_id) return null;
  const customer = q(lead.matched_customer_id);
  const accounts = await supabaseRequest<Array<{ created_at: string; store_profile_id: string | null; business_registration_number: string | null }>>(
    `store_accounts?company_id=eq.${q(companyId)}&customer_id=eq.${customer}&status=eq.active&select=created_at,store_profile_id,business_registration_number&order=created_at.asc&limit=1`);
  const account = accounts[0];
  if (!account) return null;
  const [profiles, customers, orders] = await Promise.all([
    account.store_profile_id ? supabaseRequest<Array<{ store_name: string | null; business_name: string | null; base_address: string | null; address_detail: string | null; representative_name: string | null; delivery_contact_phone: string | null; business_registration_number: string | null }>>(
      `store_profiles?id=eq.${q(account.store_profile_id)}&select=store_name,business_name,base_address,address_detail,representative_name,delivery_contact_phone,business_registration_number&limit=1`) : Promise.resolve([]),
    supabaseRequest<Array<{ customer_name: string | null; owner_mobile: string | null; representative_name: string | null; address: string | null }>>(
      `normalized_customers?company_id=eq.${q(companyId)}&id=eq.${customer}&select=customer_name,owner_mobile,representative_name,address&limit=1`),
    // store_orders에는 created_at이 없다 — 접수 시각 submitted_at(초안 등 접수 전 행은 제외).
    supabaseRequest<Array<{ submitted_at: string | null }>>(`store_orders?company_id=eq.${q(companyId)}&customer_id=eq.${customer}&submitted_at=not.is.null&select=submitted_at&order=submitted_at.asc&limit=1`)
  ]);
  const profile = profiles[0];
  const row = customers[0];
  const signup: SignupLeadValues = {
    address: profile?.base_address || row?.address,
    businessNumber: profile?.business_registration_number || account.business_registration_number,
    ownerMobile: row?.owner_mobile,
    representativeName: profile?.representative_name || row?.representative_name
  };
  return {
    addressDetail: profile?.address_detail || "",
    deliveryContactPhone: (profile?.delivery_contact_phone || "").replace(/\D/g, ""),
    fields: compareSignupWithLead({ address: lead.address, businessNumber: lead.business_number, ownerMobile: lead.owner_mobile_phone, representativeName: lead.representative_name }, signup),
    firstOrderAt: orders[0]?.submitted_at ?? null,
    ordering: Boolean(orders[0]),
    signedUpAt: account.created_at,
    storeName: profile?.store_name || profile?.business_name || row?.customer_name || ""
  };
}

/** 담당자가 고른 칸만 가입 정보로 리드에 반영하고 타임라인에 한 줄 남긴다. 반영한 칸 이름 목록을 돌려준다. */
export async function applyLeadStoreSignup(companyId: string, leadId: string, keys: readonly string[], actorName: string) {
  const current = await readLeadStoreSignup(companyId, leadId);
  if (!current) return null;
  const patch = signupLeadPatch(current.fields, keys);
  const columns = Object.keys(patch);
  if (!columns.length) return [];
  await supabaseRequest(`business_permit_leads?company_id=eq.${q(companyId)}&id=eq.${q(leadId)}`, {
    method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }) });
  const labels = SIGNUP_LEAD_FIELDS.filter((field) => columns.includes(field.column)).map((field) => field.label);
  await supabaseRequest("lead_actions", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
    company_id: companyId, lead_id: leadId, action_type: "memo", result: "가입 정보 반영", memo: `카카오 가입 정보로 바꿈: ${labels.join(", ")}`, actor_name: actorName.slice(0, 80) || "직원" }) }).catch(() => undefined);
  return labels;
}
