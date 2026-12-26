// 12/26 대표(CX-DM1): 인스타 DM은 자동 발송하지 않는다(인스타 약관·정보통신망법). 사람이 [보내기]만 누르게
// 문구를 미리 만들어 두는 "DM 준비함". 여기서는 누가 준비함에 들어오는지만 정한다.
import { extractInstagramHandle } from "./contact-channels";

export type DmQueueSource = { id: string; instagramUrl?: string | null; nextAction?: string | null; status?: string | null; excludeReason?: string | null };

/** 하루에 준비함에서 보낼 수 있는 곳(사람이 직접 보내도 계정 정지 위험을 줄이려는 회사 공통 상한). */
export const DM_QUEUE_DAILY_LIMIT = 20;

/** 준비함에 넣을 수 있나: 인스타 아이디가 있고, 연락 거부·제외·거절이 아닌 곳. */
export function dmQueueBlockReason(lead: DmQueueSource): "no_instagram" | "do_not_contact" | "closed" | null {
  if (lead.nextAction === "연락 금지" || lead.excludeReason === "연락 거부 등록") return "do_not_contact";
  if (lead.status === "제외" || lead.status === "거절") return "closed";
  if (!extractInstagramHandle(lead.instagramUrl || "")) return "no_instagram";
  return null;
}

export function splitDmQueue<T extends DmQueueSource>(leads: readonly T[]): { ready: T[]; skipped: Array<{ lead: T; reason: NonNullable<ReturnType<typeof dmQueueBlockReason>> }> } {
  const ready: T[] = [];
  const skipped: Array<{ lead: T; reason: NonNullable<ReturnType<typeof dmQueueBlockReason>> }> = [];
  for (const lead of leads) {
    const reason = dmQueueBlockReason(lead);
    if (reason) skipped.push({ lead, reason }); else ready.push(lead);
  }
  return { ready, skipped };
}
