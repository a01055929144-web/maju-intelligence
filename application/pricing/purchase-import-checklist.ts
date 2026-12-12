/** R33 PU-7 "확인할 것" 목록의 판정. 화면(React)·저장(fetch)을 모릅니다. */
export type ChecklistKind = "required" | "autoHold" | "info";
export type ChecklistItemId = "summaryRows" | "priceConflict" | "newProduct" | "unit" | "zero" | "priceJump" | "autoInfo";
export type ChecklistItem = {
  id: ChecklistItemId;
  kind: ChecklistKind;
  /** 화면 배지: 필수 / 자동 보류 / 안내 / 확인 필요(단위 빈 칸, R35) */
  badge: string;
  title: string;
  summary: string;
  /** 사람이 정해야 남은 건수. 0이면 저장을 막지 않습니다. */
  unresolved: number;
};

export type ChecklistInput = {
  skippedRows: number;
  conflicts: number;
  unresolvedConflicts: number;
  newProducts: number;
  /** 품목·과세(날짜별 저장이 아니면 단위까지)가 비었거나 중복 의심인 새 상품 */
  newProductsToFix: number;
  suspects: number;
  unitBlankRows: number;
  unitMismatchRows: number;
  relinkRows: number;
  zeroRows: number;
  priceJumpRows: number;
  priceJumpConfirmed: number;
  futureHoldProducts: number;
  undatedReplaceProducts: number;
};

const badges: Record<ChecklistKind, string> = { required: "필수", autoHold: "자동 보류", info: "안내" };

/** 해당 없는 항목은 빼고 고정된 순서로 돌려줍니다. */
export function buildChecklist(input: ChecklistInput): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  const add = (id: ChecklistItemId, kind: ChecklistKind, title: string, summary: string, unresolved = 0, badge = badges[kind]) =>
    items.push({ id, kind, badge, title, summary, unresolved });
  if (input.skippedRows) add("summaryRows", "info", "합계·제외 줄", `${input.skippedRows}줄은 저장하지 않아요`);
  if (input.conflicts) add("priceConflict", "required", "같은 날 가격 2개", `${input.conflicts}건 · 현재 매입가로 쓸 줄을 골라 주세요`, input.unresolvedConflicts);
  if (input.newProducts) {
    const required = input.newProductsToFix > 0;
    add("newProduct", required ? "required" : "info", "새 상품 · 중복 의심",
      `새 상품 ${input.newProducts}개${input.suspects ? ` · 중복 의심 ${input.suspects}건` : ""}${required ? " · 골라 주세요" : " · 저장할 때 자동으로 등록해요"}`, input.newProductsToFix);
  }
  if (input.relinkRows || input.unitBlankRows || input.unitMismatchRows) {
    const parts = [
      input.relinkRows ? `상품 연결 다시 확인 ${input.relinkRows}행` : "",
      input.unitBlankRows ? `단위 빈 칸 ${input.unitBlankRows}행(이력 저장 · 현재가 보류)` : "",
      input.unitMismatchRows ? `판매 단위와 다른 ${input.unitMismatchRows}행(자동 보류)` : ""
    ].filter(Boolean);
    const kind = input.relinkRows ? "required" : "autoHold";
    add("unit", kind, "단위", parts.join(" · "), input.relinkRows, !input.relinkRows && input.unitBlankRows ? "확인 필요" : badges[kind]);
  }
  if (input.zeroRows) add("zero", "autoHold", "0원", `0원 ${input.zeroRows}행은 이력만 저장해요`);
  if (input.priceJumpRows || input.priceJumpConfirmed) {
    add("priceJump", "autoHold", "가격 급변", input.priceJumpRows
      ? `30% 넘게 바뀐 ${input.priceJumpRows}품목은 보류 · 반영하려면 [맞음]`
      : `${input.priceJumpConfirmed}품목 모두 반영하기로 했어요`);
  }
  if (input.futureHoldProducts || input.undatedReplaceProducts) {
    add("autoInfo", "info", "자동 처리 안내", [
      input.futureHoldProducts ? `미래 날짜 ${input.futureHoldProducts}품목은 현재가를 바꾸지 않아요` : "",
      input.undatedReplaceProducts ? `기준일 없는 기존가 ${input.undatedReplaceProducts}품목은 이번 날짜 가격으로 교체` : ""
    ].filter(Boolean).join(" · "));
  }
  return items;
}

export function checklistProgress(items: readonly ChecklistItem[]) {
  const left = items.filter((item) => item.unresolved > 0).length;
  return { total: items.length, left, done: items.length - left };
}

export function checklistBlockers(items: readonly ChecklistItem[]) {
  return items.filter((item) => item.unresolved > 0).map((item) => ({ target: item.id, text: `${item.title} ${item.unresolved}건` }));
}
