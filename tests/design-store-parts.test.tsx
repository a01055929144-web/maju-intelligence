import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StoreButton, StoreChip, storeButtonClass, storeCardClass } from "../components/ui/store/store-button";
import { countViolations } from "../scripts/check-design-rules.mjs";

describe("매장(점주) 화면 공용 부품(12/8 대표 결정)", () => {
  it("버튼은 PC에서도 실제 px(48·56), 모서리는 rounded-lg", () => {
    expect(storeButtonClass()).toContain("min-h-[48px]");
    expect(storeButtonClass({ size: "lg" })).toContain("min-h-[56px]");
    expect(storeButtonClass({ variant: "kakao" })).toContain("bg-kakao");
    expect(storeButtonClass()).toContain("rounded-lg");
    expect(renderToStaticMarkup(<StoreButton>주문 보내기</StoreButton>)).toContain('type="button"');
    expect(storeCardClass).toContain("rounded-lg");
  });

  it("칩은 44px, 켜짐은 aria-pressed + 청록 채움", () => {
    const html = renderToStaticMarkup(<StoreChip selected>채소</StoreChip>);
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("min-h-[44px]");
    expect(html).toContain("bg-teal-700");
  });

  it("첫 주문 화면은 매장 부품만 쓰고 시안의 임의 모서리(14px)·높이를 남기지 않는다", () => {
    for (const path of ["components/storefront/first-order/cart-sheet.tsx", "components/storefront/first-order/first-order-picker.tsx", "components/storefront/first-order/store-home-checklist.tsx", "components/storefront/first-order/state-cards.tsx"]) {
      const source = readFileSync(path, "utf8");
      expect(source).not.toMatch(/rounded-\[\d+px\]|\bh-14\b|h-\[52px\]/);
      expect(source).toContain("store-button");
    }
  });

  it("자동 검사는 rounded-[14px] 같은 임의 모서리도 센다", () => {
    expect(countViolations('<div className="rounded-[14px] rounded-t-[20px] rounded-lg" />')["large-radius"]).toBe(2);
  });
});
