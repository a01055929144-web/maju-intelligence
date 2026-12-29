import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, test } from "vitest";
import { SourceToggle } from "../components/storefront-catalog-panel";
import { orderCutoffGuidance } from "../domains/order/order-cutoff-guidance";

describe("12/15 매장 주문 탭·마감 띠", () => {
  test("탭 순서는 전체 상품 · 받은 단가표 · 행사 · 임박", () => {
    const html = renderToStaticMarkup(createElement(SourceToggle, { source: "doc", onChange: () => undefined, badge: "행사", onBadge: () => undefined }));
    const labels = [...html.matchAll(/>(전체 상품|받은 단가표|행사|임박)</g)].map(m => m[1]);
    expect(labels).toEqual(["전체 상품", "받은 단가표", "행사", "임박"]);
    expect(html).toMatch(/aria-pressed="true"[^>]*>행사</);
  });
  test("전체 상품 링크가 없으면 받은 단가표 · 행사 · 임박만", () => {
    const html = renderToStaticMarkup(createElement(SourceToggle, { source: "doc", onChange: () => undefined, onBadge: () => undefined, showAll: false }));
    expect(html).not.toContain("전체 상품");
    expect(html).toContain("임박");
  });
  test("마감까지 남은 시간(시간·분)을 돌려준다", () => {
    const policy = { weekdays: [0, 1, 2, 3, 4, 5, 6], cutoffDaysBefore: 1, cutoffTime: "22:00", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0, holidays: [] } as never;
    const result = orderCutoffGuidance("2026-12-16", policy, new Date("2026-12-15T09:47:00+09:00"));
    expect(result.remaining).toBe("12시간 13분");
    expect(result.minutes).toBe(733);
  });
  test("주문 줄 위에 마감 띠가 붙는다", () => {
    const source = readFileSync("components/storefront-workspace.tsx", "utf8");
    expect(source).toContain('data-testid="order-deadline-strip"');
    expect(source).toContain("주문 마감까지 ${cutoff.remaining} 남음");
  });
});
