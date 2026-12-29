import { describe, expect, it } from "vitest";
import { buildRecentOrderIndex, recentOrderBadgeLabel, sortForOrderBoard } from "../domains/order/store-recent-order";

describe("12/21 매장 주문: 최근 주문 뱃지·주문판 순서", () => {
  const orders = [
    { status: "delivered", submittedAt: "2026-12-10T01:00:00Z", lines: [{ product_id: "a", quantity: 5 }] },
    { status: "submitted", submittedAt: "2026-12-18T14:30:00Z", lines: [{ product_id: "a", quantity: 2 }, { product_id: "a", quantity: 1 }, { product_id: "b", quantity: 1.5 }] },
    { status: "cancelled", submittedAt: "2026-12-20T01:00:00Z", lines: [{ product_id: "a", quantity: 9 }] },
  ];

  it("취소 주문은 빼고 품목별 가장 최근 주문의 수량(같은 주문 여러 줄 합침)을 쓴다", () => {
    const index = buildRecentOrderIndex(orders);
    expect(index.get("a")).toEqual({ submittedAt: "2026-12-18T14:30:00Z", quantity: 3 });
    expect(index.get("b")?.quantity).toBe(1.5);
    expect(index.has("c")).toBe(false);
  });

  it("뱃지 날짜는 한국 시간(12/18 15:30Z → 12/19 00:30)", () => {
    expect(recentOrderBadgeLabel({ submittedAt: "2026-12-18T15:30:00Z", quantity: 3 }, "박스")).toBe("최근 12/19 · 3박스");
    expect(recentOrderBadgeLabel({ submittedAt: "2026-12-01T00:00:00Z", quantity: 0.1 + 0.2 }, "kg")).toBe("최근 12/1 · 0.3kg");
  });

  it("주문판은 ★ → 주문 수량 많은 순 → 가나다", () => {
    const lines = [{ productId: "1", name: "다시마" }, { productId: "2", name: "가지" }, { productId: "3", name: "나물" }, { productId: "4", name: "고추" }];
    const sorted = sortForOrderBoard(lines, id => id === "4", id => ({ "3": 10, "1": 2 } as Record<string, number>)[id] ?? 0);
    expect(sorted.map(line => line.name)).toEqual(["고추", "나물", "다시마", "가지"]);
    expect(lines[0].name).toBe("다시마");
  });
});
