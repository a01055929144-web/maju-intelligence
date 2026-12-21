import { STANDARD_VISIT_RESULTS, type StandardVisitResult } from "./visit-results";

export type RecontactRules = Partial<Record<StandardVisitResult, number>>;

export function validRecontactRules(value: unknown): value is RecontactRules {
  return !!value && typeof value === "object" && !Array.isArray(value) && Object.entries(value).every(([key, days]) =>
    STANDARD_VISIT_RESULTS.includes(key as StandardVisitResult) && Number.isInteger(days) && Number(days) >= 0 && Number(days) <= 365);
}

export function nextRecontactDate(todayKst: string, days: number | undefined): string | null {
  if (days === undefined) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(todayKst) || !Number.isInteger(days) || days < 0 || days > 365) return null;
  const date = new Date(`${todayKst}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== todayKst) return null;
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** 자동일은 서버 followUpAt 한 곳에서만 확정한다. 기존 메모에는 수동 선택만 기록한다. */
export function memoRecontactDate(enabled: boolean, manual: boolean, date: string) {
  return !enabled || manual ? date : "";
}
