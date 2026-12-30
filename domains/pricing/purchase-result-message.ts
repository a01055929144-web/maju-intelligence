/** 매입 저장 결과 문장을 화면용으로 나눈다: 요약 문장 목록 + 이력만 저장한 행을 이유별로 묶은 표. */
export type HeldRowGroup = { reason: string; rows: Array<{ row: number; name: string }> };
export type PurchaseResultView = { summary: string[]; held: HeldRowGroup[] };

const HELD_MARK = "이력만 저장: ";

export function splitPurchaseResultMessage(message: string): PurchaseResultView {
  const at = message.indexOf(HELD_MARK);
  const head = at >= 0 ? message.slice(0, at) : message;
  const tail = at >= 0 ? message.slice(at + HELD_MARK.length) : "";
  const summary = head.split(/(?<=[.다])\s+(?=\S)/).map(part => part.trim()).filter(Boolean);
  const groups = new Map<string, HeldRowGroup>();
  for (const item of tail.split(" · ")) {
    const match = /^(\d+)행 (.+?): (.+)$/.exec(item.trim());
    if (!match) { if (item.trim()) summary.push(item.trim()); continue; }
    const reason = match[3].trim();
    const group = groups.get(reason) ?? { reason, rows: [] };
    group.rows.push({ row: Number(match[1]), name: match[2].trim() });
    groups.set(reason, group);
  }
  return { summary, held: Array.from(groups.values()).sort((a, b) => b.rows.length - a.rows.length) };
}
