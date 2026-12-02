export type MarkerStatus = "complete" | "needs-check" | null;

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
