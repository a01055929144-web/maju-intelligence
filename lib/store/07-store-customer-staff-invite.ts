import "server-only";

import { createHash, randomBytes } from "crypto";
import { normalizeOwnerMobile } from "../../domains/store/owner-phone";
import { supabaseRequest } from "../store";
import { isStoreMemberCompanyAllowlisted } from "./07-store-member-feature";

const q = encodeURIComponent;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function customerStaffInviteEnabled(companyId: string) {
  return process.env.STORE_MEMBER_SESSION_ENABLED === "true" && isStoreMemberCompanyAllowlisted(companyId) &&
    (process.env.FEATURE_STORE_CUSTOMER_STAFF_INVITES_COMPANY_IDS || "").split(",").some(id => id.trim() === companyId);
}

export async function listCustomerStaffInvites(companyId: string, customerId: string) {
  const [rows, accounts] = await Promise.all([
    supabaseRequest<Array<{ id: string; display_name: string; phone: string; expires_at: string; consumed_at: string | null; cancelled_at: string | null }>>(
      `store_customer_staff_invites?select=id,display_name,phone,expires_at,consumed_at,cancelled_at&company_id=eq.${q(companyId)}&customer_id=eq.${q(customerId)}&order=created_at.desc&limit=30`),
    supabaseRequest<Array<{ id: string }>>(
      `store_accounts?select=id&company_id=eq.${q(companyId)}&customer_id=eq.${q(customerId)}&status=eq.active&limit=1`),
  ]);
  return { storeReady: Boolean(accounts[0]), invites: rows.map(row => ({ id: row.id, displayName: row.display_name,
    phoneLast4: row.phone.slice(-4), expiresAt: row.expires_at,
    status: row.consumed_at ? "joined" : row.cancelled_at ? "cancelled" : new Date(row.expires_at).getTime() <= Date.now() ? "expired" : "pending" })) };
}

export async function createCustomerStaffInvite(input: { companyId: string; customerId: string; displayName: string; phone: string; actorMemberId: string }) {
  const phone = normalizeOwnerMobile(input.phone);
  const displayName = input.displayName.trim();
  if (!phone || !displayName || displayName.length > 100) return null;
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  await supabaseRequest("rpc/prepare_store_customer_staff_invite_v1", { method: "POST",
    body: JSON.stringify({ p_company_id: input.companyId, p_customer_id: input.customerId,
      p_prepared_by_company_member_id: input.actorMemberId, p_display_name: displayName,
      p_phone: phone, p_invite_token_hash: hashToken(token), p_expires_at: expiresAt }) });
  return { token, expiresAt };
}

export async function cancelCustomerStaffInvite(companyId: string, customerId: string, inviteId: string) {
  await supabaseRequest(`store_customer_staff_invites?company_id=eq.${q(companyId)}&customer_id=eq.${q(customerId)}&id=eq.${q(inviteId)}&consumed_at=is.null&cancelled_at=is.null`, {
    method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ cancelled_at: new Date().toISOString() }) });
}

export async function getPreparedCustomerStaffInvite(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || process.env.STORE_MEMBER_SESSION_ENABLED !== "true" ||
    !(process.env.FEATURE_STORE_CUSTOMER_STAFF_INVITES_COMPANY_IDS || "").trim()) return null;
  const rows = await supabaseRequest<Array<{ id: string; company_id: string; customer_id: string; phone: string }>>(
    `store_customer_staff_invites?select=id,company_id,customer_id,phone&invite_token_hash=eq.${hashToken(token)}&consumed_at=is.null&cancelled_at=is.null&expires_at=gt.${q(new Date().toISOString())}&limit=1`);
  const invite = rows[0];
  if (!invite || !customerStaffInviteEnabled(invite.company_id)) return null;
  const accounts = await supabaseRequest<Array<{ id: string }>>(
    `store_accounts?select=id&company_id=eq.${q(invite.company_id)}&customer_id=eq.${q(invite.customer_id)}&status=eq.active&business_status=in.(active,registration_pending)&limit=1`);
  return accounts[0] ? { companyId: invite.company_id, memberId: invite.id, role: "staff" as const,
    storeAccountId: accounts[0].id, expectedPhone: invite.phone, customerInvite: true as const } : null;
}

export async function acceptCustomerStaffInvite(token: string, authUserId: string, kakaoPhone: string) {
  return supabaseRequest<Record<string, unknown>>("rpc/accept_store_customer_staff_invite_v1", { method: "POST",
    body: JSON.stringify({ p_invite_token_hash: hashToken(token), p_auth_user_id: authUserId, p_kakao_phone: kakaoPhone }) });
}
