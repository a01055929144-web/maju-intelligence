import { describe, expect, it } from "vitest";
import { parseStoreRecipesInput, recipeCategories, recipeOrderLines, storeRecipesProblem } from "../domains/order/store-order-recipes";

const id = (n: number) => `60000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const kimchi = { name: "김치찌개 세트", category: "찌개·국", items: [{ productId: id(1), quantity: 1 }, { productId: id(2), quantity: 0.5 }, { productId: id(3), quantity: 2 }] };

describe("12/21 매장 레시피 규칙", () => {
  it("배수는 1배 수량에 곱하고 소수 셋째 자리로, 직접 고친 수량·이번엔 뺌을 따른다", () => {
    expect(recipeOrderLines(kimchi, 2)).toEqual([
      { productId: id(1), quantity: 2, edited: false }, { productId: id(2), quantity: 1, edited: false }, { productId: id(3), quantity: 4, edited: false }]);
    expect(recipeOrderLines(kimchi, 0.5).map(line => line.quantity)).toEqual([0.5, 0.25, 1]);
    const adjusted = recipeOrderLines(kimchi, 1, { [id(1)]: 3 }, new Set([id(3)]));
    expect(adjusted).toEqual([{ productId: id(1), quantity: 3, edited: true }, { productId: id(2), quantity: 0.5, edited: false }]);
    expect(kimchi.items[0].quantity).toBe(1);
  });

  it("저장 전 검사: 빈 이름·재료 없음·같은 재료·잘못된 수량·이름 중복", () => {
    expect(storeRecipesProblem([kimchi])).toBeNull();
    expect(storeRecipesProblem([{ ...kimchi, name: " " }])).toBe("레시피 이름을 적어 주세요.");
    expect(storeRecipesProblem([{ ...kimchi, items: [] }])).toContain("재료를 하나 이상");
    expect(storeRecipesProblem([{ ...kimchi, items: [{ productId: id(1), quantity: 1 }, { productId: id(1), quantity: 2 }] }])).toContain("같은 재료");
    expect(storeRecipesProblem([{ ...kimchi, items: [{ productId: id(1), quantity: 0.0001 }] }])).toContain("수량");
    expect(storeRecipesProblem([kimchi, { ...kimchi, name: " 김치찌개 세트 " }])).toContain("두 개");
  });

  it("서버 입력 검사와 분류 칩", () => {
    expect(parseStoreRecipesInput([{ name: " 튀김 ", category: " ", items: [{ productId: id(1), quantity: 1 }] }])).toEqual([{ name: "튀김", category: null, items: [{ productId: id(1), quantity: 1 }] }]);
    expect(parseStoreRecipesInput([{ name: "a", items: [{ productId: "x", quantity: 1 }] }])).toBeNull();
    expect(parseStoreRecipesInput([{ name: "a", items: [{ productId: id(1), quantity: "1" }] }])).toBeNull();
    expect(recipeCategories([kimchi, { ...kimchi, name: "b", category: null }, { ...kimchi, name: "c", category: "반찬" }])).toEqual(["찌개·국", "반찬"]);
  });
});
