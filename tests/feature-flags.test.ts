import { afterEach, describe, expect, it } from "vitest";
import { isFeatureEnabled } from "../lib/feature-flags";

const prior = { ...process.env };
afterEach(() => { process.env = { ...prior }; });

describe("company pricing gates", () => {
  it("requires both the deployment switch and an exact company ID", () => {
    process.env.FEATURE_PRICING_COMPANY_IDS = "company-a,company-b";
    expect(isFeatureEnabled("PRICING", "company-a")).toBe(false);
    process.env.PRICE_SHEETS_ENABLED = "true";
    expect(isFeatureEnabled("PRICING", "company-a")).toBe(true);
    expect(isFeatureEnabled("PRICING", "company-c")).toBe(false);
  });

  it("keeps ordering off without its public link prerequisites", () => {
    process.env.FEATURE_STORE_ORDERING_COMPANY_IDS = "company-a";
    process.env.STORE_ORDERING_ENABLED = "true";
    expect(isFeatureEnabled("STORE_ORDERING", "company-a")).toBe(false);
    process.env.PRICE_SHEETS_ENABLED = "true";
    process.env.STORE_LINK_SECRET = "a".repeat(32);
    process.env.STORE_PUBLIC_BASE_URL = "https://example.com";
    expect(isFeatureEnabled("STORE_ORDERING", "company-a")).toBe(true);
    expect(isFeatureEnabled("STORE_ORDERING", "company-b")).toBe(false);
  });

  it("prefers a global feature switch over a company allowlist", () => {
    process.env.FEATURE_PRODUCT_IMPORT_TARGETS_COMPANY_IDS = "company-a";
    expect(isFeatureEnabled("PRODUCT_IMPORT_TARGETS", "company-b")).toBe(false);
    process.env.FEATURE_PRODUCT_IMPORT_TARGETS = "true";
    expect(isFeatureEnabled("PRODUCT_IMPORT_TARGETS", "company-b")).toBe(true);
    expect(isFeatureEnabled("PRODUCT_IMPORT_TARGETS")).toBe(true);
  });

  it("preserves existing global import switches while allowing a company rollout", () => {
    process.env.IMPORT_ROW_EDITOR_ENABLED = "true";
    expect(isFeatureEnabled("IMPORT_ROW_EDITOR", "company-b")).toBe(true);
    delete process.env.IMPORT_ROW_EDITOR_ENABLED;
    process.env.FEATURE_IMPORT_ROW_EDITOR_COMPANY_IDS = "company-a";
    expect(isFeatureEnabled("IMPORT_ROW_EDITOR", "company-a")).toBe(true);
    expect(isFeatureEnabled("IMPORT_ROW_EDITOR", "company-b")).toBe(false);
  });

  it("keeps login global-only until a company can be identified before authentication", () => {
    process.env.FEATURE_ACCOUNT_LOGIN_V2_COMPANY_IDS = "company-a";
    expect(isFeatureEnabled("ACCOUNT_LOGIN_V2", "company-a")).toBe(false);
    process.env.ACCOUNT_LOGIN_V2_ENABLED = "true";
    expect(isFeatureEnabled("ACCOUNT_LOGIN_V2", "company-a")).toBe(true);
  });

  it("keeps store costs off until a company is explicitly allowed", () => {
    expect(isFeatureEnabled("STORE_COSTS", "company-a")).toBe(false);
    process.env.FEATURE_STORE_COSTS_COMPANY_IDS = "company-a";
    expect(isFeatureEnabled("STORE_COSTS", "company-a")).toBe(true);
    expect(isFeatureEnabled("STORE_COSTS", "company-b")).toBe(false);
  });

  it("keeps the received-documents home off and scoped to its company allowlist", () => {
    expect(isFeatureEnabled("STORE_RECEIVED_DOCUMENTS_HOME", "company-a")).toBe(false);
    process.env.FEATURE_STORE_RECEIVED_DOCUMENTS_HOME_COMPANY_IDS = "company-a";
    expect(isFeatureEnabled("STORE_RECEIVED_DOCUMENTS_HOME", "company-a")).toBe(true);
    expect(isFeatureEnabled("STORE_RECEIVED_DOCUMENTS_HOME", "company-b")).toBe(false);
  });

  it("keeps the mobile store shell off and scoped to its company allowlist", () => {
    expect(isFeatureEnabled("STORE_MOBILE_ORDER_PAGES", "company-a")).toBe(false);
    expect(isFeatureEnabled("MOBILE_SHELL_V2", "company-a")).toBe(false);
    process.env.FEATURE_STORE_MOBILE_ORDER_PAGES_COMPANY_IDS = "company-a";
    process.env.FEATURE_MOBILE_SHELL_V2_COMPANY_IDS = "company-a";
    expect(isFeatureEnabled("STORE_MOBILE_ORDER_PAGES", "company-a")).toBe(true);
    expect(isFeatureEnabled("MOBILE_SHELL_V2", "company-a")).toBe(true);
    expect(isFeatureEnabled("STORE_MOBILE_ORDER_PAGES", "company-b")).toBe(false);
    expect(isFeatureEnabled("MOBILE_SHELL_V2", "company-b")).toBe(false);
  });

  it("keeps one-order-per-day off until the CX-157 SQL is applied and a company is allowed", () => {
    expect(isFeatureEnabled("STORE_ONE_ORDER_PER_DAY", "company-a")).toBe(false);
    process.env.FEATURE_STORE_ONE_ORDER_PER_DAY_COMPANY_IDS = "company-a";
    expect(isFeatureEnabled("STORE_ONE_ORDER_PER_DAY", "company-a")).toBe(true);
    expect(isFeatureEnabled("STORE_ONE_ORDER_PER_DAY", "company-b")).toBe(false);
  });

  it("keeps Stage D order IDs off until a company is explicitly allowed", () => {
    expect(isFeatureEnabled("STAGE_D_ORDER_IDS", "company-a")).toBe(false);
    process.env.FEATURE_STAGE_D_ORDER_IDS_COMPANY_IDS = "company-a";
    expect(isFeatureEnabled("STAGE_D_ORDER_IDS", "company-a")).toBe(true);
    expect(isFeatureEnabled("STAGE_D_ORDER_IDS", "company-b")).toBe(false);
  });

  it("keeps Stage D completion off independently from order ID projection", () => {
    process.env.FEATURE_STAGE_D_ORDER_IDS_COMPANY_IDS = "company-a";
    expect(isFeatureEnabled("STAGE_D_ORDER_COMPLETION", "company-a")).toBe(false);
    process.env.FEATURE_STAGE_D_ORDER_COMPLETION_COMPANY_IDS = "company-a";
    expect(isFeatureEnabled("STAGE_D_ORDER_COMPLETION", "company-a")).toBe(true);
    expect(isFeatureEnabled("STAGE_D_ORDER_COMPLETION", "company-b")).toBe(false);
  });

  it("keeps price explanations off by default and allows only listed companies", () => {
    expect(isFeatureEnabled("PRICE_EXPLANATION", "company-a")).toBe(false);
    process.env.FEATURE_PRICE_EXPLANATION_COMPANY_IDS = "company-a";
    expect(isFeatureEnabled("PRICE_EXPLANATION", "company-a")).toBe(true);
    expect(isFeatureEnabled("PRICE_EXPLANATION", "company-b")).toBe(false);
  });
});
