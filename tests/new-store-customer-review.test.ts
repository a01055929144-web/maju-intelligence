import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { uniqueBusinessNumberCandidate } from "../lib/pricing/store-customer-review";

describe("CX-124 new store customer review", () => {
  it("keeps the distributor boundary and reuses existing review RPCs", () => {
    const route = readFileSync("app/api/business-partners/new-stores/route.ts", "utf8");
    expect(route).toContain('scopeHasCapability(scope, "manage_customers")');
    expect(route).toContain('isFeatureEnabled("PARTNER_REGISTRATION"');
    expect(route).toContain('isFeatureEnabled("NEW_STORE_CUSTOMER_REVIEW"');
    expect(route).toContain("reviewCandidates");
    expect(route).toContain("confirmNewCustomer");
    expect(route).toContain("linkExistingCustomer");
  });

  it("does not modify store profile or price-publication routes", () => {
    const route = readFileSync("app/api/business-partners/new-stores/route.ts", "utf8");
    expect(route).not.toContain("store_profiles");
    expect(route).not.toContain("price_public");
    expect(route).not.toContain("tax_invoice_email");
    expect(route).not.toContain("expected_opening_date");
  });

  it("protects write requests and does not cache review responses", () => {
    const route = readFileSync("app/api/business-partners/new-stores/route.ts", "utf8");
    expect(route).toContain('request.headers.get("origin")');
    expect(route).toContain('"Cache-Control": "no-store"');
  });

  it("shows explicit loading, error, empty, and privacy states", () => {
    const component = readFileSync("components/partners/new-store-customer-review.tsx", "utf8");
    expect(component).toContain("LoadingState");
    expect(component).toContain("ErrorState");
    expect(component).toContain("EmptyState");
    expect(component).toContain("출입 비밀번호");
  });

  it("auto-links only one exact business-number match", () => {
    const exact = { customerId: "same", name: "기존 매출처", address: null, reason: "business_number" as const };
    const weak = { customerId: "weak", name: "이름 후보", address: null, reason: "name_address" as const };
    expect(uniqueBusinessNumberCandidate([exact, weak])).toEqual(exact);
    expect(uniqueBusinessNumberCandidate([weak])).toBeNull();
    expect(uniqueBusinessNumberCandidate([exact, { ...exact, customerId: "ambiguous" }])).toBeNull();
  });

  it("keeps the overwrite guard and existing profile-change notification path", () => {
    const route = readFileSync("app/api/business-partners/new-stores/route.ts", "utf8");
    const customerStore = readFileSync("lib/store.ts", "utf8");
    const notificationRoute = readFileSync("app/api/customer/store-notifications/route.ts", "utf8");
    expect(route).toContain("uniqueBusinessNumberCandidate");
    expect(route).toContain("linkExistingCustomer");
    expect(customerStore).toContain("options.createOnly");
    expect(notificationRoute).toContain('type === "store_profile_changed"');
  });
});
