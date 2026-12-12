import { describe, expect, it } from "vitest";
import { getCustomerNavigationGroups } from "../lib/customer-navigation";
import { mobileNavItems } from "../lib/mobile/nav-items";
import { mobileNavKeysByPermission, mobilePageAllowed } from "../domains/organization/menu-by-permission";
import { gateByPermission, isMenuAllowed } from "../domains/organization/permission-gate";
import type { RolePermissionKey } from "../domains/organization/role-settings";

const hrefs = (permissions?: RolePermissionKey[]) => getCustomerNavigationGroups(true, "owner", true, true, undefined, true, permissions).flatMap((group) => group.items.flatMap((item) => [item.href, ...(item.children?.map((child) => child.href) ?? [])]));

describe("gateByPermission / isMenuAllowed", () => {
  const driver = { rolePermissionGroup: "delivery" as const, rolePermissions: ["delivery_app"] as RolePermissionKey[] };
  it("keeps the legacy rule while the permission setting is off or the person has no group", () => {
    expect(gateByPermission(driver, "orders_fulfillment", true, false)).toBe(true);
    expect(gateByPermission({ rolePermissions: [] }, "delivery_app", false, true)).toBe(false);
    expect(gateByPermission(null, "delivery_app", true, true)).toBe(true);
  });
  it("uses the permission list once it is on and the person has a group", () => {
    expect(gateByPermission(driver, "delivery_app", false, true)).toBe(true);
    expect(gateByPermission(driver, "orders_fulfillment", true, true)).toBe(false);
  });
  it("menu items need any of the listed permissions; no setting = everything visible", () => {
    expect(isMenuAllowed(["sales_leads_map", "delivery_app"], ["delivery_app"])).toBe(true);
    expect(isMenuAllowed("export_data", ["delivery_app"])).toBe(false);
    expect(isMenuAllowed("export_data", undefined)).toBe(true);
    expect(isMenuAllowed(undefined, [])).toBe(true);
  });
});

describe("PC sidebar by permission", () => {
  it("shows everything when the permission setting is off", () => {
    const all = hrefs(undefined);
    for (const href of ["/leads", "/orders", "/routes/today", "/revenue/products"]) expect(all).toContain(href);
  });
  it("a delivery-only person sees delivery menus but not sales, orders, pricing", () => {
    const list = hrefs(["delivery_app"]);
    expect(list).toEqual(expect.arrayContaining(["/dashboard", "/map", "/routes/today", "/map?view=history"]));
    for (const href of ["/leads", "/revenue/contacts", "/orders", "/revenue/pricing/documents", "/revenue/products"]) expect(list).not.toContain(href);
  });
  it("orders permission opens only the order menus", () => {
    const list = hrefs(["orders_fulfillment"]);
    expect(list).toEqual(expect.arrayContaining(["/orders", "/orders/fulfillment", "/revenue/pricing/links"]));
    expect(list).not.toContain("/routes/today");
  });
});

describe("mobile bottom menu by permission", () => {
  it("keeps the four slots when the setting is off", () => {
    expect(mobileNavItems(true).map((item) => item.key)).toEqual(["today", "map", "leads", "history"]);
  });
  it("delivery only: today, map, stops (not leads), history", () => {
    const items = mobileNavItems(true, ["delivery_app"]);
    expect(items.map((item) => item.key)).toEqual(["today", "map", "leads", "history"]);
    expect(items[2]).toMatchObject({ label: "정류장", href: "/mobile/map?tab=stops" });
  });
  it("sales only: no today; leads stay leads", () => {
    const items = mobileNavItems(true, ["sales_leads_map"]);
    expect(items.map((item) => item.key)).toEqual(["map", "leads", "history"]);
    expect(items[1].label).toBe("리드");
  });
  it("no mobile permission: only history; pages are blocked except history", () => {
    expect(mobileNavKeysByPermission(["export_data"])).toEqual(["history"]);
    expect(mobilePageAllowed("history", ["export_data"])).toBe(true);
    expect(mobilePageAllowed("map", ["export_data"])).toBe(false);
    expect(mobilePageAllowed("leads", ["delivery_app"])).toBe(false);
    expect(mobilePageAllowed("leads", undefined)).toBe(true);
  });
});
