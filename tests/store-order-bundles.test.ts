import { describe, expect, it } from "vitest";
import { linesForBundle, moveItem, parseStoreBundlesInput, storeBundlesProblem } from "../domains/order/store-order-bundles";

const id = (n: number) => `60000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("12/21 매장 내 묶음 규칙", () => {
  it("이름 빈칸·중복·같은 품목 두 번·개수 한도를 사람 말로 알려 준다", () => {
    expect(storeBundlesProblem([{ name: "냉장고", productIds: [id(1)] }])).toBeNull();
    expect(storeBundlesProblem([{ name: " ", productIds: [] }])).toBe("묶음 이름을 적어 주세요.");
    expect(storeBundlesProblem([{ name: "냉장고", productIds: [] }, { name: " 냉장고 ", productIds: [] }])).toContain("두 개");
    expect(storeBundlesProblem([{ name: "a", productIds: [id(1), id(1)] }])).toContain("같은 품목");
    expect(storeBundlesProblem(Array.from({ length: 21 }, (_, i) => ({ name: `b${i}`, productIds: [] })))).toContain("20개");
  });

  it("서버 입력은 모양이 틀리면 null, 맞으면 이름을 다듬어 돌려준다", () => {
    expect(parseStoreBundlesInput([{ name: " 냉동고 ", productIds: [id(2)] }])).toEqual([{ name: "냉동고", productIds: [id(2)] }]);
    expect(parseStoreBundlesInput({ name: "a" })).toBeNull();
    expect(parseStoreBundlesInput([{ name: "a", productIds: ["x"] }])).toBeNull();
    expect(parseStoreBundlesInput([{ name: 1, productIds: [] }])).toBeNull();
  });

  it("묶음 품목은 점주가 정한 순서, 전체는 묶음 순서대로 겹치면 한 번, 행사 줄은 같은 품목으로 함께", () => {
    const lines = [{ productId: id(1), key: "a" }, { productId: id(2), key: "b" }, { productId: id(2), key: "b-promo" }, { productId: id(3), key: "c" }];
    const bundles = [{ name: "냉장고", productIds: [id(3), id(1)] }, { name: "자주", productIds: [id(1), id(2), id(9)] }];
    expect(linesForBundle(lines, bundles, "냉장고").map(line => line.key)).toEqual(["c", "a"]);
    expect(linesForBundle(lines, bundles, null).map(line => line.key)).toEqual(["c", "a", "b", "b-promo"]);
    expect(linesForBundle(lines, bundles, "없음")).toEqual([]);
  });

  it("한 칸 위·아래, 끝에서는 그대로", () => {
    expect(moveItem(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveItem(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]);
  });
});
