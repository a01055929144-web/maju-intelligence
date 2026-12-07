import { describe, expect, it } from "vitest";
import { buildChecklist, checklistBlockers, checklistProgress, type ChecklistInput } from "../application/pricing/purchase-import-checklist";

const none: ChecklistInput = { skippedRows: 0, conflicts: 0, unresolvedConflicts: 0, newProducts: 0, newProductsToFix: 0, suspects: 0, unitBlankRows: 0, unitMismatchRows: 0, relinkRows: 0, zeroRows: 0, priceJumpRows: 0, priceJumpConfirmed: 0, futureHoldProducts: 0, undatedReplaceProducts: 0 };

describe("매입가 확인할 것 목록", () => {
  it("해당 없는 항목은 숨기고 고정 순서로 보여 준다", () => {
    expect(buildChecklist(none)).toEqual([]);
    const all = buildChecklist({ ...none, skippedRows: 1, conflicts: 1, newProducts: 1, unitBlankRows: 1, zeroRows: 1, priceJumpRows: 1, futureHoldProducts: 1 });
    expect(all.map((item) => item.id)).toEqual(["summaryRows", "priceConflict", "newProduct", "unit", "zero", "priceJump", "autoInfo"]);
  });

  it("사람이 정해야 하는 것만 막는다", () => {
    const items = buildChecklist({ ...none, conflicts: 3, unresolvedConflicts: 2, newProducts: 4, newProductsToFix: 1, suspects: 1, zeroRows: 1, priceJumpRows: 2 });
    expect(items.map((item) => [item.id, item.badge, item.unresolved])).toEqual([
      ["priceConflict", "필수", 2], ["newProduct", "필수", 1], ["zero", "자동 보류", 0], ["priceJump", "자동 보류", 0]
    ]);
    expect(checklistProgress(items)).toEqual({ total: 4, left: 2, done: 2 });
    expect(checklistBlockers(items).map((reason) => reason.text)).toEqual(["같은 날 가격 2개 2건", "새 상품 · 중복 의심 1건"]);
  });

  it("고칠 것이 없는 새 상품은 안내만 한다(자동 생성)", () => {
    expect(buildChecklist({ ...none, newProducts: 4 })[0]).toMatchObject({ kind: "info", badge: "안내", unresolved: 0 });
  });

  it("단위 빈 칸은 확인 필요(막지 않음), 연결 재확인은 필수", () => {
    expect(buildChecklist({ ...none, unitBlankRows: 2 })[0]).toMatchObject({ badge: "확인 필요", unresolved: 0 });
    expect(buildChecklist({ ...none, unitMismatchRows: 2 })[0]).toMatchObject({ badge: "자동 보류", unresolved: 0 });
    expect(buildChecklist({ ...none, unitBlankRows: 2, relinkRows: 1 })[0]).toMatchObject({ badge: "필수", unresolved: 1 });
  });
});
