import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { StoreMemberViews } from "@/components/store-member-views";

vi.mock("server-only", () => ({}));

const account = {
  companyId: "00000000-0000-4000-8000-000000000001",
  storeAccountId: "20000000-0000-4000-8000-000000000001",
  customerName: "합성 선택 매장",
  hasCostAccess: false,
  canManageMembers: false,
  canManageAddress: false,
  documents: [],
};

const render = (latestPriceSheet?: { href: string; title: string; validUntil: string }) => renderToStaticMarkup(
  <StoreMemberViews account={account} historyDetails={false} historyError={false} home={<p>홈</p>}
    latestPriceSheet={latestPriceSheet} menu={["/store", "/store", "/store", "/store", "/store"]}
    orders={[]} stores={[]} today="2026-12-21" view="home" />,
);

describe("store home latest price sheet", () => {
  it("shows the selected store, valid date, and scoped document link", () => {
    const html = render({ href: "/store?view=home&document=issued-synthetic", title: "합성 최신 단가표", validUntil: "2099-12-31" });

    expect(html).toContain("최신 유효 단가표");
    expect(html).toContain("합성 선택 매장");
    expect(html).toContain("합성 최신 단가표");
    expect(html).toContain("유효기간 2099-12-31");
    expect(html).toContain("/store?view=home&amp;document=issued-synthetic");
  });

  it("does not invent a card when no valid sheet exists", () => {
    expect(render()).not.toContain("최신 유효 단가표");
  });
});
