const unfinished = ["submitted", "received", "in_delivery"];

export function kstOrderDay(now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(now);
}

export function isPastDelivery(row: { status: string; deliveryDate: string | null }, today: string) {
  return Boolean(row.deliveryDate && row.deliveryDate < today && unfinished.includes(row.status));
}

export function pastDeliveryFilter(today: string) {
  return `status=in.(${unfinished.join(",")})&delivery_date=lt.${today}`;
}
