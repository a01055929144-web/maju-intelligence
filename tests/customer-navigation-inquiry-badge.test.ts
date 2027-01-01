import { describe, expect, it } from "vitest";
import { getCustomerNavigationGroups } from "../lib/customer-navigation";

// 12/28: 연락 전 매장 문의가 있으면 [리드] 메뉴에 배지.
it("연락 전 문의 수를 리드 메뉴 배지로 보인다", () => {
  const lead = (count?: number) => getCustomerNavigationGroups(false, "owner", true, true, 0, false, undefined, count)
    .flatMap(group => group.items).find(item => item.href === "/leads");
  expect(lead(2)?.badge).toBe("문의 2");
  expect(lead(0)?.badge).toBeUndefined();
  expect(lead()?.badge).toBeUndefined();
});

describe("partner referral inbox menu", () => {
  it("shows 받은 상담 under 영업 only when the partner network is on", () => {
    const find = (on: boolean) => getCustomerNavigationGroups(false, "owner", false, false, undefined, false, undefined, undefined, on)
      .flatMap(group => group.items).find(item => item.href === "/partners/referrals");
    expect(find(true)?.label).toBe("받은 상담");
    expect(find(false)).toBeUndefined();
  });
  it("keeps the inquiry badge on 리드 together with the inbox menu", () => {
    const sales = getCustomerNavigationGroups(false, "owner", false, false, undefined, false, undefined, 3, true)[1];
    expect(sales.items.find(item => item.href === "/leads")?.badge).toBe("문의 3");
    expect(sales.items.some(item => item.href === "/partners/referrals")).toBe(true);
  });
});

describe("store inquiry menu (P-7)", () => {
  const sales = (count?: number, on = true) => getCustomerNavigationGroups(false, "owner", false, false, undefined, false, undefined, count, false, on)[1];
  it("shows 매장 문의 with the new count and moves the badge off 리드", () => {
    const items = sales(4).items;
    expect(items.find(item => item.href === "/partners/inquiries")).toMatchObject({ label: "매장 문의", badge: "4" });
    expect(items.find(item => item.href === "/leads")?.badge).toBeUndefined();
  });
  it("shows the menu without a badge at 0 and hides it when the feature is off", () => {
    expect(sales(0).items.find(item => item.href === "/partners/inquiries")?.badge).toBeUndefined();
    expect(sales(2, false).items.some(item => item.href === "/partners/inquiries")).toBe(false);
  });
});
