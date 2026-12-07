/** R32 FO-5: 고객사 '새 매장 확인' 화면의 순수 규칙(문구·거름·일치 근거). */
export type ReviewReason = "business_number" | "name_address";
export type FirstOrderSummary = { orderId: string; submittedAt: string; status: string; total: number | null; itemCount: number; lines: Array<{ name: string; spec: string; quantity: number }> };

/** "방금" / "n분 전" / "n시간 전" / "n일 전". */
export function elapsedLabel(from: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(from)) / 60000));
  if (!Number.isFinite(minutes)) return "";
  return minutes < 1 ? "방금" : minutes < 60 ? `${minutes}분 전` : minutes < 1440 ? `${Math.floor(minutes / 60)}시간 전` : `${Math.floor(minutes / 1440)}일 전`;
}

/** 기존 매출처 후보가 왜 올라왔는지(서버가 아는 근거만). '다름' 칩은 근거 데이터가 없어 만들지 않는다. */
export function matchChips(reason: ReviewReason) {
  return reason === "business_number" ? ["사업자번호 같음"] : ["상호 같음", "주소 같음"];
}

/** "양파 15kg ×2 · 돼지 앞다리 1kg ×1 외 2개" — 앞 두 줄만 보이고 나머지는 개수. */
export function firstOrderLinesText(lines: ReadonlyArray<{ name: string; spec: string; quantity: number }>, itemCount = lines.length) {
  const shown = lines.slice(0, 2).map((line) => `${[line.name, line.spec].filter(Boolean).join(" ")} ×${line.quantity}`).join(" · ");
  return itemCount > 2 ? `${shown} 외 ${itemCount - 2}개` : shown;
}

export type ReviewFilter = "none" | "signup" | "registered" | "needs";
/** 주문이 들어온 매장이 '확인 필요', 아직 주문 없는 등록 매장이 '매장 등록'. */
export function reviewFilterOf<T extends { storeAccountId: string }>(items: readonly T[], firstOrders: Readonly<Record<string, unknown>>, filter: ReviewFilter) {
  return items.filter((item) => filter === "needs" ? item.storeAccountId in firstOrders : filter === "registered" ? !(item.storeAccountId in firstOrders) : true);
}
