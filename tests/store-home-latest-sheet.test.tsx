import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { StoreMemberViews } from "@/components/store-member-views";

vi.mock("server-only", () => ({}));
vi.mock("@/components/store/store-home-benefits", () => ({ StoreHomeBenefits: () => <p>우리 지역 제휴 혜택</p> }));

const account = {
  companyId: "00000000-0000-4000-8000-000000000001",
  storeAccountId: "20000000-0000-4000-8000-000000000001",
  customerName: "합성 선택 매장",
  hasCostAccess: false,
  canManageMembers: false,
  canManageAddress: false,
  documents: [],
};

const render = (catalogHref?: string) => renderToStaticMarkup(
  <StoreMemberViews account={{ ...account, catalogHref }} historyDetails={false} historyError={false} home={<p>홈</p>}
    homeOrder={{ href: "/store?view=order#issued-synthetic", error: false, summary: null }}
    menu={["/store", "/store?view=order", "/store", "/store", "/store"]}
    orders={[]} stores={[]} today="2026-12-21" view="home" />,
);

describe("S14 매장 홈", () => {
  it("선택 매장의 전체 상품으로 바로 가고 제휴와 최근 주문이 뒤따른다", () => {
    const html = render("/store?view=order#synthetic-catalog");
    expect(html).toContain("합성 선택 매장");
    expect(html).toContain('href="/store?view=order#synthetic-catalog"');
    expect(html).not.toContain("issued-synthetic");
    expect(html).not.toContain("최신 유효 단가표");
    expect(html.indexOf("주문하기")).toBeGreaterThanOrEqual(0);
    expect(html.indexOf("우리 지역 제휴 혜택")).toBeGreaterThan(html.indexOf("주문하기"));
    expect(html.indexOf("최근 주문")).toBeGreaterThan(html.indexOf("우리 지역 제휴 혜택"));
  });
  it("전체 상품이 없으면 기존 주문 링크를 보존한다", () => {
    const html = render();
    expect(html).not.toContain("최신 유효 단가표");
    expect(html).toContain('href="/store?view=order#issued-synthetic"');
  });
});
