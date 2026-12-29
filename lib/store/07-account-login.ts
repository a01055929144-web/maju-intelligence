import { isProductionStoreConfigured, supabaseRequest } from "./00-core";

export async function getAppUserLoginMethods(userId: string): Promise<{ kakao: boolean; loginId: string; password: boolean }> {
  if (!isProductionStoreConfigured() || !userId) return { kakao: false, loginId: "", password: false };
  const rows = await supabaseRequest<Array<{ kakao_user_id: string | null; login_id: string | null; password_hash: string | null }>>(
    `app_users?select=kakao_user_id,login_id,password_hash&id=eq.${encodeURIComponent(userId)}&limit=1`
  ).catch(() => []);
  return { kakao: Boolean(rows[0]?.kakao_user_id), loginId: rows[0]?.login_id || "", password: Boolean(rows[0]?.password_hash) };
}

export async function claimLegacyCustomerSessionUpgrade(userId: string): Promise<number | null> {
  if (!isProductionStoreConfigured() || !userId) return null;
  const rows = await supabaseRequest<Array<{ session_version: number }>>(
    `app_users?id=eq.${encodeURIComponent(userId)}&or=(session_version.eq.1,session_version.is.null)&select=session_version`,
    { method: "PATCH", body: JSON.stringify({ session_version: 2 }) }
  ).catch(() => []);
  return rows[0]?.session_version === 2 ? 2 : null;
}
