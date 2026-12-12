export type MarkerStatus = "complete" | "needs-check" | null;

export function markerIndustryIcon(industry?: string): string {
  const value = (industry || "").trim().toLowerCase();
  if (!value || value === "미분류") return "📍";
  if (/카페|커피|디저트|베이커리|제과|빵/.test(value)) return "☕";
  if (/소매|마트|편의점|슈퍼|유통|상점/.test(value)) return "🛍️";
  if (/음식|식당|한식|중식|일식|양식|분식|주점|치킨|구이|뷔페|급식/.test(value)) return "🍽️";
  return "📍";
}

export function markerNameLines(rawName: string): string[] {
  const name = rawName.trim().replace(/\s+/g, " ");
  if (!name) return [];
  const clipped = name.length > 16 ? `${name.slice(0, 15)}…` : name;
  const words = clipped.split(" ");
  if (words.length > 1) {
    const second = words.at(-1)!;
    const first = words.slice(0, -1).join(" ");
    if (first.length <= 9 && second.length <= 9) return [first, second];
  }
  return clipped.length > 8 ? [clipped.slice(0, 8), clipped.slice(8)] : [clipped];
}

export function markerStatus(needsCheck?: boolean, completed?: boolean): MarkerStatus {
  return needsCheck ? "needs-check" : completed ? "complete" : null;
}
