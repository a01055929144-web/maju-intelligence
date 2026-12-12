import { describe, expect, it } from "vitest";

import { customerNavigationGroups, flattenCustomerNavigationItems, getCustomerNavigationGroups, holdNavigationGroups } from "../lib/customer-navigation";

describe("customer navigation", () => {
  it("shows only the order inbox's pending company-notification badge without mutating shared navigation", () => {
    const order = (count?: number | "unavailable", role = "owner") => flattenCustomerNavigationItems(getCustomerNavigationGroups(false, role, true, true, count)).find(item => item.href === "/orders");
    expect(order(2)?.badge).toBe("2");
    expect(order(1)?.badge).toBe("1");
    expect(order(100)?.badge).toBe("99+");
    expect(order(0)?.badge).toBeUndefined();
    expect(order(-1)?.badge).toBeUndefined();
    expect(order(Number.NaN)?.badge).toBeUndefined();
    expect(order("unavailable")?.badge).toBe("조회 실패");
    expect(order(2, "driver")).toBeUndefined();
    expect(order()?.badge).toBeUndefined();
    expect(flattenCustomerNavigationItems(getCustomerNavigationGroups(false, "owner", true, true, 2)).find(item => item.href === "/revenue/pricing/links")?.badge).toBeUndefined();
  });
  it("keeps today separate above the core groups", () => {
    expect(customerNavigationGroups.map((group) => group.label)).toEqual(["홈", "영업", "물류", "설정"]);
    expect(customerNavigationGroups[0].items.map((item) => item.label)).toEqual(["홈"]);
  });

  it("keeps the focused sales and logistics destinations reachable", () => {
    const flattened = flattenCustomerNavigationItems();

    expect(flattened.map((item) => item.href)).toEqual(expect.arrayContaining([
      "/dashboard",
      "/leads", "/revenue/contacts",
      "/map", "/routes/today", "/map?view=history",
      "/dashboard/settings/company", "/dashboard/settings/staff", "/settings/billing"
    ]));
    expect(flattened.map((item) => item.label)).toEqual(expect.arrayContaining(["영업 기록", "배송 이력"]));
    expect(customerNavigationGroups.find((group) => group.label === "설정")?.items.map((item) => item.label)).toContain("데이터 가져오기");
    expect(flattened.map((item) => item.label)).toEqual(expect.arrayContaining(["새로 가져오기", "업로드 이력"]));
    expect(flattened.map((item) => item.label)).not.toContain("연락 기록");
  });

  it("exposes held destinations only through the explicit module switch", () => {
    const focused = getCustomerNavigationGroups(false);
    expect(focused.map((group) => group.label)).toEqual(["홈", "영업", "물류", "ERP"]);
    expect(focused.find((group) => group.label === "ERP")?.items).toHaveLength(3);
    const expanded = getCustomerNavigationGroups(true);
    expect(expanded.map((group) => group.label)).toEqual(["홈", "영업", "물류", "ERP"]);
    expect(flattenCustomerNavigationItems(expanded)).toEqual(expect.arrayContaining(flattenCustomerNavigationItems(holdNavigationGroups)));
    expect(expanded.find((group) => group.label === "ERP")?.items.slice(0, 3).map((item) => item.label)).toEqual(["상품관리", "매출처", "매입처"]);
  });

  it("shows only approved pricing links without opening other held modules", () => {
    const pricing = getCustomerNavigationGroups(false, "owner", true, false);
    const hrefs = flattenCustomerNavigationItems(pricing).map((item) => item.href);
    expect(hrefs).toContain("/revenue/pricing/documents");
    expect(hrefs).toContain("/revenue/pricing/promotions");
    expect(hrefs).toContain("/revenue/pricing");
    expect(hrefs).toContain("/revenue/products");
    expect(hrefs).not.toContain("/revenue/pricing/links");
    expect(hrefs).not.toContain("/orders");
    expect(hrefs).not.toContain("/crm/summary");
    const enabled = getCustomerNavigationGroups(false, "owner", true, true);
    expect(enabled.map((group) => group.label)).toEqual(["홈", "영업", "판매", "주문", "물류", "ERP"]);
    expect(flattenCustomerNavigationItems(enabled).map((item) => item.href)).toEqual(expect.arrayContaining(["/orders", "/revenue/pricing/links"]));
    expect(flattenCustomerNavigationItems(enabled).map((item) => item.href)).not.toContain("/revenue/pricing/order-settings");
    expect(enabled.find((group) => group.label === "ERP")?.items[0].label).toBe("상품관리");
    expect(getCustomerNavigationGroups(false, "driver", true, true).map((group) => group.label)).not.toContain("주문");
    expect(getCustomerNavigationGroups(false, "driver", true, true).map((group) => group.label)).not.toContain("판매");
  });

  it("keeps price management as three role-aware child destinations", () => {
    const owner = getCustomerNavigationGroups(false, "owner", true, false).find((group) => group.label === "판매")?.items.find((item) => item.label === "가격 관리");
    expect(owner?.children?.map((item) => item.label)).toEqual(["판매가·카탈로그", "견적서·단가표", "행사·임박"]);
    const sales = flattenCustomerNavigationItems(getCustomerNavigationGroups(false, "sales", true, false)).map((item) => item.label);
    expect(sales).toContain("견적서·단가표");
    expect(sales).toContain("행사·임박");
    expect(sales).not.toContain("판매가·카탈로그");
  });

  it("keeps the three core ERP directories visible without the hold switch", () => {
    const erp = getCustomerNavigationGroups(false, "owner", false, false).find((group) => group.label === "ERP");
    expect(erp?.items.map((item) => item.href)).toEqual(["/revenue/products", "/crm/timeline", "/purchasing/suppliers"]);
  });

  it("moves performance into the home tabs instead of a separate sales menu", () => {
    const labelsFor = (role: string) => flattenCustomerNavigationItems(getCustomerNavigationGroups(false, role)).map((item) => item.label);

    for (const role of ["owner", "manager", "sales", "driver"]) expect(labelsFor(role)).not.toContain("성과");
    expect(labelsFor("owner")).toContain("홈");
  });

  it("does not duplicate an exact navigation destination", () => {
    const identities = flattenCustomerNavigationItems().map((item) => `${item.active}:${item.href}`);
    expect(new Set(identities).size).toBe(identities.length);
  });

  it("does not expose the future group messaging placeholder", () => {
    expect(flattenCustomerNavigationItems().map((item) => item.label)).not.toContain("단체메시지");
  });

  it("shows 출고 준비 under 주문 right after 주문 관리 only when the fulfillment feature is on", () => {
    const hrefs = (enabled: boolean, role = "owner") => flattenCustomerNavigationItems(getCustomerNavigationGroups(false, role, true, true, undefined, enabled)).map((item) => item.href);
    expect(hrefs(false)).not.toContain("/orders/fulfillment");
    const on = hrefs(true);
    expect(on.indexOf("/orders/fulfillment")).toBe(on.indexOf("/orders") + 1);
    expect(hrefs(true, "sales")).toContain("/orders/fulfillment");
    expect(hrefs(true, "driver")).toContain("/orders/fulfillment");
  });
});

