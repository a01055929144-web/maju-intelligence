export type RecontactBucket = "overdue" | "today" | "upcoming";
export type MetPerson = "representative" | "keyman" | "staff" | "absent";
export type FieldHoliday = { kind: "weekly" | "fixed" | "date"; weekday: number | null; month: number | null; day: number | null; holiday_date: string | null };

export function fieldContactHolidayDates(rows: readonly FieldHoliday[], capturedAt: string): string[] {
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(capturedAt));
  const date = new Date(`${day}T00:00:00Z`);
  const dates: string[] = [];
  for (let i = 0; i < 14; i += 1) {
    const key = date.toISOString().slice(0, 10);
    if (rows.some((row) => row.kind === "date" ? row.holiday_date === key
      : row.kind === "fixed" ? row.month === date.getUTCMonth() + 1 && row.day === date.getUTCDate()
        : row.weekday === date.getUTCDay())) dates.push(key);
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return dates;
}

/** Stored follow-up dates are local business dates; compare the date part, not UTC instants. */
export function recontactBucket(followUpAt: string | null | undefined, today: string): RecontactBucket | null {
  const date = followUpAt?.slice(0, 10);
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return date < today ? "overdue" : date === today ? "today" : "upcoming";
}

/** Follow-up is scheduled for 09:00 Korea time, moving weekends and company holidays forward. */
export function nextFieldContactFollowUp(capturedAt: string, person: MetPerson, hasMaterial: boolean, holidays: readonly string[] = []): string {
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(capturedAt));
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + (person === "absent" || !hasMaterial ? 1 : person === "staff" ? 2 : 3));
  const closed = new Set(holidays);
  while (date.getUTCDay() === 0 || date.getUTCDay() === 6 || closed.has(date.toISOString().slice(0, 10))) date.setUTCDate(date.getUTCDate() + 1);
  return `${date.toISOString().slice(0, 10)}T09:00:00+09:00`;
}
