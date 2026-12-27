import { isIsoDate } from "@/domains/shared/kst-date";

export type StoreHistoryPeriod = "month" | "previous" | "three" | "custom";

const iso = (date: Date) => date.toISOString().slice(0, 10);
const monthStart = (today: string, offset: number) => {
  const [year, month] = today.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + offset, 1));
};

export function storeHistoryDateRange(period: StoreHistoryPeriod, today: string, customFrom?: string, customTo?: string) {
  if (!isIsoDate(today)) throw new Error("기준 날짜를 확인해 주세요.");
  if (period === "custom") return isIsoDate(customFrom || "") && isIsoDate(customTo || "") && customFrom! <= customTo!
    ? { from: customFrom!, to: customTo! } : null;
  if (period === "previous") return { from: iso(monthStart(today, -1)), to: iso(new Date(monthStart(today, 0).getTime() - 86_400_000)) };
  if (period === "three") return { from: iso(monthStart(today, -2)), to: today };
  return { from: iso(monthStart(today, 0)), to: iso(new Date(monthStart(today, 1).getTime() - 86_400_000)) };
}
