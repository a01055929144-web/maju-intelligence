import { describe, expect, it } from "vitest";
import { promoFirst } from "../components/public-pricing-document";

describe("담기 모드 행사 품목 먼저", () => {
  it("배지 있는 품목을 앞으로, 나머지는 원래 순서", () => {
    expect(promoFirst([{ id: 1, badge: "" }, { id: 2, badge: "행사" }, { id: 3, badge: null }, { id: 4, badge: "행사" }]).map((row) => row.id)).toEqual([2, 4, 1, 3]);
  });
});
