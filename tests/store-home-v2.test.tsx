import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { StoreHomeV2, storeHomeStepIndex, type StoreHomeV2Props } from "@/components/storefront/store-home-v2";

const base: StoreHomeV2Props = {
  deliveryLabel: "12/21(월)", cutoff: { open: true, minutes: 200, remaining: "3시간 20분" }, deliveryBlocked: null,
  favoritesCount: 0, canOrder: true, openOrder: null, changedPricesCount: 0,
  deliveryAddress: "서울 합성구 합성로 12", policyNote: "후결제 안내",
  onFavorites: vi.fn(), onAll: vi.fn(), onPriceChanges: vi.fn(), onHistory: vi.fn(), onInfo: vi.fn(),
};

describe("매장 홈 새 모양(스티치 #2183)", () => {
  it("배송·마감 한 줄 띠와 주 행동 하나", () => {
    const html = renderToStaticMarkup(<StoreHomeV2 {...base} />);
    expect(html).toContain("12/21(월) 배송 · 주문 마감까지 3시간 20분");
    expect(html).toContain("주문하기");
    expect(html).not.toContain("즐겨찾기로 주문");
    expect(html).not.toContain("내 주문");
    expect(html).not.toContain("광고");
  });

  it("★ 품목이 있으면 '★ 즐겨찾기로 주문'이 주 행동, 전체 상품은 링크", () => {
    const html = renderToStaticMarkup(<StoreHomeV2 {...base} favoritesCount={4} />);
    expect(html).toContain("lucide-star");
    expect(html).toContain("즐겨찾기로 주문 (4)");
    expect(html).toContain("전체 상품 보기");
  });

  it("진행 중 주문만 카드, 가격 숨김이면 합계 없음", () => {
    const html = renderToStaticMarkup(<StoreHomeV2 {...base} openOrder={{ dateLabel: "12/21(월)", status: "in_delivery", lineNames: ["합성 양파 2망"], moreCount: 3, total: null, progressText: null }} />);
    expect(html).toContain("내 주문");
    expect(html).toContain("배송 중");
    expect(html).toContain("외 3개");
    expect(html).not.toContain("합계");
    expect(storeHomeStepIndex("in_delivery")).toBe(2);
    expect(storeHomeStepIndex("cancelled")).toBe(-1);
  });

  it("마감이 지나면 rose 띠, 배송 권역 확인 필요면 그 안내", () => {
    expect(renderToStaticMarkup(<StoreHomeV2 {...base} cutoff={{ open: false, minutes: 0, remaining: "0분" }} />)).toContain("주문 마감 — 다른 배송일을 골라 주세요");
    expect(renderToStaticMarkup(<StoreHomeV2 {...base} deliveryBlocked="매장 주소·배송 권역 확인이 필요합니다" />)).toContain("매장 주소·배송 권역 확인이 필요합니다");
  });

  it("12/21 대표: 홈에 [지난 주문 그대로]가 없다", () => {
    const html = renderToStaticMarkup(<StoreHomeV2 {...base} favoritesCount={2} />);
    expect(html).not.toContain("지난 주문 그대로");
    expect(html).toContain("즐겨찾기로 주문");
  });
});
