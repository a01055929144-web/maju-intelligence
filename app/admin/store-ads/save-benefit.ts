"use server";

import { adsAdmin, type Region } from "@/lib/store-ads";
import { supabaseRequest } from "@/lib/store";
import { benefitMembers } from "./benefit-members";

export async function savePartnerBenefit(data: FormData) {
  if (!(await adsAdmin())) return "관리자 권한을 확인해 주세요.";
  const field = (name: string) => String(data.get(name) ?? "").trim();
  const id = field("existing");
  const condition = field("condition");
  if (condition.length > 80 || /[\x00-\x1f\u2028\u2029]/.test(condition)) return "조건은 한 줄로 80자까지 입력해 주세요.";
  const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  if ((id && !uuid.test(id)) || !uuid.test(field("group"))) return "지역 묶음을 확인해 주세요.";
  const groups = await supabaseRequest<Region[]>(
    "ad_region_groups?select=id,districts,all_dongs,company_ids&id=eq." + field("group")
  );
  const member = (await benefitMembers(groups)).find(item => item.id === field("member"));
  if (!member?.groupIds.includes(field("group"))) return "참여사와 지역 묶음을 다시 확인해 주세요.";
  const fields = { partner_membership_id: member.id, condition_text: condition || null, partner_label: member.name };
  if (id) {
    const rows = await supabaseRequest<{ id: string }[]>(
      `ad_store_benefits?id=eq.${id}&region_group_id=eq.${field("group")}&partner_membership_id=is.null&select=id`,
      { method: "PATCH", body: JSON.stringify(fields) }
    );
    return rows.length === 1 ? null : "이미 연결되었거나 변경된 혜택입니다. 새로고침해 주세요.";
  }
  const title = field("title");
  const start = new Date(field("start") + "T00:00:00+09:00");
  const end = new Date(field("end") + "T00:00:00+09:00");
  if (!title || title.length > 80 || !(end >= start)) return "혜택 이름과 기간을 확인해 주세요.";
  end.setUTCDate(end.getUTCDate() + 1);
  await supabaseRequest("ad_store_benefits", { method: "POST", body: JSON.stringify({
    ...fields, title, region_group_id: field("group"), starts_at: start.toISOString(),
    ends_at: end.toISOString(), unit_fee_krw: 0, enabled: false,
  }) });
  return null;
}
