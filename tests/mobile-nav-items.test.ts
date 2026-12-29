import { describe, expect, it } from "vitest";
import { mobileNavItems } from "@/lib/mobile/nav-items";

describe("mobileNavItems", () => {
  it("uses real employee pages without hash navigation", () => {
    expect(mobileNavItems(true).map(item => item.href)).toEqual(["/mobile/today", "/mobile/map", "/mobile/leads", "/mobile/history"]);
  });
  it("replaces leads with stops for delivery-only staff", () => {
    expect(mobileNavItems(false)[2]).toMatchObject({ href: "/mobile/map?tab=stops", label: "정류장" });
  });
});
