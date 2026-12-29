const DAY_MS = 86_400_000;

function dayNumber(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.slice(0, 10));
  if (!match) return null;
  const [, year, month, day] = match;
  const time = Date.UTC(Number(year), Number(month) - 1, Number(day));
  return new Date(time).toISOString().slice(0, 10) === `${year}-${month}-${day}` ? time / DAY_MS : null;
}

export type DocumentExpiryNotice = {
  daysRemaining: number;
  label: string;
  level: "expired" | "today" | "tomorrow" | "soon" | "active";
  endsFrom: string;
};

export function documentExpiryNotice(validUntil: string, today: string): DocumentExpiryNotice | null {
  const validDay = dayNumber(validUntil), currentDay = dayNumber(today);
  if (validDay === null || currentDay === null) return null;
  const daysRemaining = validDay - currentDay;
  const endsFrom = new Date((validDay + 1) * DAY_MS).toISOString().slice(0, 10);
  if (daysRemaining < 0) return { daysRemaining, endsFrom, label: "기간 지남", level: "expired" };
  if (daysRemaining === 0) return { daysRemaining, endsFrom, label: "오늘 만료", level: "today" };
  if (daysRemaining === 1) return { daysRemaining, endsFrom, label: "1일 후 만료", level: "tomorrow" };
  if (daysRemaining <= 7) return { daysRemaining, endsFrom, label: `${daysRemaining}일 후 만료`, level: "soon" };
  return { daysRemaining, endsFrom, label: `${daysRemaining}일 후 만료`, level: "active" };
}
