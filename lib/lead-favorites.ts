import type { LeadFavoriteRepository } from "@/domains/lead/lead-favorite";
import { supabaseRequest } from "@/lib/store";

type RpcRow = {
  lead_id: string;
  starred: boolean;
  starred_at: string | null;
  starred_by_name: string | null;
  starred_by_user_id: string | null;
};

/** 12/26: [진행 중] 탭 조회용 — 회사가 ★한 리드 id(최대 500). */
export async function listCompanyFavoriteLeadIds(companyId: string): Promise<string[]> {
  const rows = await supabaseRequest<Array<{ lead_id: string }>>(`company_lead_favorites?company_id=eq.${encodeURIComponent(companyId)}&select=lead_id&order=starred_at.desc&limit=500`);
  return rows.map((row) => row.lead_id);
}

export const leadFavoriteRepository: LeadFavoriteRepository = {
  async getMany(companyId, leadIds) {
    const rows = await supabaseRequest<RpcRow[]>(`company_lead_favorites?company_id=eq.${encodeURIComponent(companyId)}&lead_id=in.(${leadIds.map((id) => encodeURIComponent(id)).join(",")})&select=lead_id,starred_at,starred_by_name,starred_by_user_id`);
    return rows.map((row) => ({
      leadId: row.lead_id,
      starred: true,
      starredAt: row.starred_at,
      starredByName: row.starred_by_name,
      starredByUserId: row.starred_by_user_id
    }));
  },
  async set(input) {
    const rows = await supabaseRequest<RpcRow[]>("rpc/set_company_lead_favorite_v1", {
      method: "POST",
      body: JSON.stringify({
        p_actor_name: input.actorName,
        p_actor_user_id: input.actorUserId,
        p_company_id: input.companyId,
        p_lead_id: input.leadId,
        p_starred: input.starred
      })
    });
    const row = rows[0];
    if (!row) throw new Error("즐겨찾기 저장 결과를 확인할 수 없습니다.");
    return {
      leadId: row.lead_id,
      starred: row.starred,
      starredAt: row.starred_at,
      starredByName: row.starred_by_name,
      starredByUserId: row.starred_by_user_id
    };
  }
};

// 12/25: 회사 목록(FEATURE_LEAD_FAVORITES_COMPANY_IDS)만 본다. 예전에는 FEATURE_LEAD_FAVORITES=true도 함께
// 요구해, 12/20 그 값을 "전 회사 스위치"로 오해해 false로 바꾸자 대표 회사 ★가 사라졌다. 전 회사 켜기는 없다.
export function leadFavoritesEnabled(companyId: string) {
  return (process.env.FEATURE_LEAD_FAVORITES_COMPANY_IDS || "")
    .split(",")
    .some((id) => id.trim() === companyId);
}
