import { supabaseRequest } from "../store";

const q = encodeURIComponent;

/** 반응 숫자 직원 이름: [넣고 옴] 기록에 남긴 그때 이름(driver_name_snapshot). 회사 경계 안에서만. */
export async function readDropStaffNames(companyId: string, staffIds: readonly string[]) {
  const ids = Array.from(new Set(staffIds.filter((id) => /^[0-9a-f-]{36}$/i.test(id)))).slice(0, 200);
  if (!ids.length) return {};
  const rows = await supabaseRequest<Array<{ driver_member_id: string; driver_name_snapshot: string | null }>>(
    `delivery_route_stops?select=driver_member_id,driver_name_snapshot&company_id=eq.${q(companyId)}&stop_type=eq.sales&driver_member_id=in.(${ids.map(q).join(",")})&driver_name_snapshot=not.is.null&order=route_date.desc&limit=1000`);
  const names: Record<string, string> = {};
  for (const row of rows) if (!names[row.driver_member_id] && row.driver_name_snapshot) names[row.driver_member_id] = row.driver_name_snapshot.slice(0, 40);
  return names;
}
