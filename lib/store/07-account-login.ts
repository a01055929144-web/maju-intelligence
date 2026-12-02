import { isProductionStoreConfigured, supabaseRequest } from "./00-core";

export async function getAppUserLoginMethods(userId: string): Promise<{ kakao: boolean; loginId: string; password: boolean }> {
  if (!isProductionStoreConfigured() || !userId) return { kakao: false, loginId: "", password: false };
  const rows = await supabaseRequest<Array<{ kakao_user_id: string | null; login_id: string | null; password_hash: string | null }>>(
    `app_users?select=kakao_user_id,login_id,password_hash&id=eq.${encodeURIComponent(userId)}&limit=1`
  ).catch(() => []);
  return { kakao: Boolean(rows[0]?.kakao_user_id), loginId: rows[0]?.login_id || "", password: Boolean(rows[0]?.password_hash) };
}
