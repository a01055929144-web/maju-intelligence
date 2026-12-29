import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workspace = readFileSync("components/pricing-documents-workspace.tsx", "utf8");
const picker = readFileSync("components/pricing-product-picker.tsx", "utf8");
const basket = readFileSync("components/pricing-promotion-basket.tsx", "utf8");

describe("가격 문서 행사·임박 등록", () => {
  it("현재 편집 화면에서 종류를 골라 등록하고 기존 초안에 담는다", () => {
    expect(picker).toContain('onOpenLibrary("행사")');
    expect(picker).toContain('onOpenLibrary("임박")');
    expect(workspace).toContain("onOpenLibrary={setPromotionBasketKind}");
    expect(workspace).toContain("await addPromotions(fresh.filter");
    expect(workspace).toContain("audienceEnabled={promotionAudienceEnabled}");
    expect(workspace).not.toContain('window.open("/revenue/pricing/promotions?add=1"');
  });

  it("부분 저장도 성공한 행사 ID를 문서 연결 콜백에 전달한다", () => {
    expect(basket).toContain("createdIds.push(promotionId)");
    expect(basket).toContain("await onCreated?.(createdIds)");
  });
});
