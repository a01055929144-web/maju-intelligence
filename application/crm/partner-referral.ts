import { publicCategories, type PublicCategory } from "@/domains/partner/public-menu";
import { referralDisplay, type ReferralRow } from "@/domains/partner/referral-display";

const stages = {
  sent: "new", accepted: "active", contacted: "active", quoted: "active",
  first_trade: "done", closed: "done", rejected: "done",
} as const;

/** 대상사 API가 권한과 참여 범위를 확인한 행만 변환한다. 다른 회사로 전환할 때 이전 행을 버린다. */
export function partnerReferralCrm(row: ReferralRow, companyId: string, now: number) {
  if (!companyId || row.target_company_id !== companyId || row.source_company_id === companyId) return null;
  if (!Object.hasOwn(stages, row.status) || !Object.hasOwn(publicCategories, row.category)) return null;

  const status = row.status as keyof typeof stages;
  const ended = row.refused_at ?? row.relationship_ended_at;
  const stage = ended ? "done" : stages[status];
  const display = referralDisplay(row, now);
  const statusLabel = row.refused_at ? "연락 거부" : row.relationship_ended_at ? "종료"
    : status === "sent" ? "보냄" : display.statusLabel;
  const item = {
    kind: "partner-referral" as const, id: row.id, title: publicCategories[row.category as PublicCategory] + " 제휴 상담",
    counterpart: row.store_name, stage, statusLabel, receivedAt: row.consent_at,
    contactVisible: !ended && status !== "sent" && status !== "rejected" && Boolean(row.contact_phone?.trim()),
    dueAt: stage === "done" ? null : row.due_at, overdue: stage !== "done" && display.overdue,
  };

  // 담당자는 변경자가 아니다. 재배정·기한 수정도 updated_at을 갱신하므로 중간 단계를 추측하지 않는다.
  const events = [{ at: row.consent_at, actor: "매장", kind: "상담 요청" }];
  if (ended) {
    events.push({ at: ended, actor: "기록 없음", kind: statusLabel });
  } else if (Date.parse(row.updated_at) > Date.parse(row.consent_at)) {
    events.push({ at: row.updated_at, actor: "기록 없음", kind: "최근 변경 · " + statusLabel });
  }
  return { item, events };
}
