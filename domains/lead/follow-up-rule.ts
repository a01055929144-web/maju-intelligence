export type RecontactBucket = "overdue" | "today" | "upcoming";

/** Stored follow-up dates are local business dates; compare the date part, not UTC instants. */
export function recontactBucket(followUpAt: string | null | undefined, today: string): RecontactBucket | null {
  const date = followUpAt?.slice(0, 10);
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return date < today ? "overdue" : date === today ? "today" : "upcoming";
}
