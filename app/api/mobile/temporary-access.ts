import { supabaseRequest } from "@/lib/store";

export const koreaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());

export async function temporaryTodayFilter(companyId: string, userId?: string) {
  if (!userId) return "";
  const rows = await supabaseRequest<Array<{ permission_role: string | null }>>(
    `company_members?select=permission_role&company_id=eq.${encodeURIComponent(companyId)}&user_id=eq.${encodeURIComponent(userId)}&status=eq.active&limit=1`,
  );
  return rows[0]?.permission_role === "temporary" ? `&route_date=eq.${koreaToday()}` : "";
}
