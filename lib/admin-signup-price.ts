import { supabaseRequest } from "@/lib/store/00-core";
import type { AdminSession } from "@/lib/auth";

export function canSetSignupPrice(session: AdminSession | null) {
  return Boolean(session?.userId && session.role === "super_admin" && session.appRole === "maju_super_admin" && !session.mustChangePassword);
}

export async function readSignupPrice(companyId: string) {
  try {
    const rows = await supabaseRequest<{ open_on_signup: boolean }[]>(
      `company_store_price_policy?company_id=eq.${encodeURIComponent(companyId)}&select=open_on_signup&limit=1`,
      { cache: "no-store" },
    );
    return rows[0]?.open_on_signup ?? false;
  } catch (error) {
    if (error instanceof Error && /PGRST205|42P01|42703/.test(error.message)) return false;
    throw error;
  }
}
