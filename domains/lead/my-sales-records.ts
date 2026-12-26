// 12/26 대표: 모바일 [기록] 탭이 리마인드 한 칸뿐이라 비어 보였다 → 내가 남긴 연락·방문 기록과 다시 연락할 곳을 보여 준다.
export type MySalesRecordSource = {
  id: string;
  leadId: string;
  businessName: string;
  actionType: string;
  result?: string;
  memo?: string;
  actorName?: string;
  followUpAt?: string;
  createdAt: string;
};

export type MySalesRecords<T extends MySalesRecordSource> = { recent: T[]; upcoming: T[]; todayCount: number; weekCount: number };

const kstDate = (value: string | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(typeof value === "string" ? new Date(value) : value);

/**
 * 내 기록만(작성자 이름이 같은 것) 골라:
 * - recent: 최근 7일, 최신순 30개
 * - upcoming: 다시 연락할 날짜가 있는 리드(리드마다 가장 최근 기록 하나), 날짜 이른 순 20개 — 지난 날짜가 맨 위
 */
export function buildMySalesRecords<T extends MySalesRecordSource>(items: readonly T[], actorName: string, now = new Date()): MySalesRecords<T> {
  const mine = items.filter((item) => (item.actorName || "").trim() === actorName.trim());
  const today = kstDate(now);
  const weekAgo = kstDate(new Date(now.getTime() - 6 * 86_400_000));
  const recent = mine.filter((item) => kstDate(item.createdAt) >= weekAgo).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const latestByLead = new Map<string, T>();
  for (const item of [...mine].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) if (!latestByLead.has(item.leadId)) latestByLead.set(item.leadId, item);
  const upcoming = Array.from(latestByLead.values()).filter((item) => item.followUpAt).sort((a, b) => (a.followUpAt || "").localeCompare(b.followUpAt || ""));
  return {
    recent: recent.slice(0, 30),
    todayCount: recent.filter((item) => kstDate(item.createdAt) === today).length,
    upcoming: upcoming.slice(0, 20),
    weekCount: recent.length
  };
}
