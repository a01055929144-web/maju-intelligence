import { priceSheetsEnabled } from "./pricing/feature";
import { storeOrderingEnabled } from "./pricing/store-order-feature";

export const companyFeatures = [
  "PARTNER_NETWORK", "PARTNER_COLLECTION", "PARTNER_SETTLEMENT", "PRICING", "STORE_ORDERING", "ORDER_LIVE_UPDATES", "ACCOUNT_LOGIN_V2", "DISTRIBUTOR_SALES", "MARGIN_TEMPLATES", "PROMOTION_AUDIENCE", "STORE_GRADES", "STORE_CATALOG_LINK", "COMPANY_LINK_UNIFY", "STORE_RELATION_HOME", "ADMIN_STORE_CONNECTION", "STORE_SIGNUP_LINK", "STORE_PHONE_LINK", "STORE_RECEIVED_ORDER_HOME", "STORE_MOBILE_ORDER_PAGES", "STORE_ONE_ORDER_PER_DAY", "ORDER_LINE_REQUESTS",
  "COMPANY_SALES_LINK",
  "COMPANY_LOGO",
  "COMPANY_DOCUMENTS",
  "CUSTOMER_ITEMS_IMPORT", "PRODUCT_IMPORT_AUDIT_V2", "IMPORT_ROW_EDITOR",
  "PRODUCT_IMPORT_TARGETS", "COMPANY_FIELD_DEFINITIONS", "PRODUCT_CATEGORIES", "COMMON_CATEGORY_MAPPING", "STORE_COSTS", "STAGE_D_ORDER_IDS", "STAGE_D_ORDER_COMPLETION",
  "CUSTOMER_FIXED_ITEMS",
  "STORE_PRICE_SEARCH", "PARTNER_REGISTRATION", "PARTNER_CONTACTS_V2", "PRICE_EXPLANATION", "NEW_STORE_CUSTOMER_REVIEW", "MOBILE_SHELL_V2",
  "STORE_BUSINESS_IDENTITY", "STORE_PROFILE_DELIVERY", "STORE_PROFILE_INVITATIONS", "STORE_SETTLEMENT_ACCOUNT", "STORE_HOME_V2",
  "STORE_ORDER_BUNDLES", "STORE_ORDER_RECIPES", "STORE_SHARED_CART", "LEAD_VISIT_MATERIALS", "DELIVERY_OPS_ONE_PAGE",
  "LEAD_SEMAS_ENRICH", "LEAD_VISIT_NEEDED_PRIORITY", "LEAD_NEW_STORE_PRIORITY", "ADMIN_STORE_MANAGEMENT", "ADMIN_TEST_ORDER_DELETE", "STORE_PROFILE_SETTINGS", "DRIVER_SALES_STOPS", "STORE_ORDER_HISTORY", "STORE_LINE_REQUESTS", "STORE_PAYMENT_STATUS", "COMPANY_MOBILE_V1", "ROUTE_SALES_STOPS", "DELIVERY_ROUTE_IMPORT", "ERP_ORDER_DOCUMENTS", "PARTNER_PAYMENTS", "STORE_RECEIVED_DOCUMENTS_HOME", "DRIVER_RECEIPT_WORKFLOW", "DRIVER_RUN_EXPERIENCE", "DELIVERY_ORDER_PHOTOS", "CUSTOMER_ORDER_DELIVERY_STATUS", "FIELD_RECORDS", "PARTNER_PAYMENT_ALLOCATION", "FIELD_CONTACT_V1", "STORE_AUTO_ORDER", "FIRST_ORDER_V2", "NEW_STORE_REVIEW_V2", "LANDING_V1", "PURCHASE_IMPORT_CHECKLIST_V2",
  "PURCHASE_UPLOAD_ALERT",
  "PRODUCT_MASTER_IMPORT",
  "LEAD_KAKAO_INDUSTRY", "COMPANY_RECONTACT_RULES", "MOBILE_SALES_PHOTO_REQUIRED"
] as const;
export type CompanyFeature = (typeof companyFeatures)[number];

const legacyGlobalFlags: Partial<Record<CompanyFeature, string>> = {
  ACCOUNT_LOGIN_V2: "ACCOUNT_LOGIN_V2_ENABLED",
  CUSTOMER_ITEMS_IMPORT: "CUSTOMER_ITEMS_IMPORT_ENABLED",
  PRODUCT_IMPORT_AUDIT_V2: "PRODUCT_IMPORT_AUDIT_V2_ENABLED",
  IMPORT_ROW_EDITOR: "IMPORT_ROW_EDITOR_ENABLED",
  PRODUCT_IMPORT_TARGETS: "PRODUCT_IMPORT_TARGETS_ENABLED",
  COMPANY_FIELD_DEFINITIONS: "COMPANY_FIELD_DEFINITIONS_ENABLED",
  PRODUCT_CATEGORIES: "PRODUCT_CATEGORIES_ENABLED",
  MARGIN_TEMPLATES: "MARGIN_TEMPLATES_ENABLED"
};

/** Existing global switches keep their current behavior while company rollout is introduced. */
export function isFeatureEnabled(feature: CompanyFeature, companyId?: string | null): boolean {
  // 기능 묶음(관리자 화면) 새로 읽기 — 서버에서만 등록돼 있음(lib/feature-profiles-runtime.ts). 화면·엣지에서는 아무 일 없음.
  (globalThis as { __majuFeatureProfileTick?: () => void }).__majuFeatureProfileTick?.();
  if (feature === "PRICING" && !priceSheetsEnabled()) return false;
  if (feature === "STORE_ORDERING" && (!priceSheetsEnabled() || !storeOrderingEnabled())) return false;
  const legacy = legacyGlobalFlags[feature];
  const globalEnabled = process.env[`FEATURE_${feature}`] === "true" || (legacy && process.env[legacy] === "true");
  if (feature === "ACCOUNT_LOGIN_V2") return Boolean(globalEnabled); // Company is unknown before login.
  if (globalEnabled && feature !== "PARTNER_NETWORK" && feature !== "PARTNER_COLLECTION" && feature !== "PARTNER_SETTLEMENT") return true;
  return !!companyId && (process.env[`FEATURE_${feature}_COMPANY_IDS`] || "")
    .split(",").some((id) => id.trim() === companyId);
}

export function hasFeatureRollout(feature: CompanyFeature): boolean {
  return isFeatureEnabled(feature) || Boolean((process.env[`FEATURE_${feature}_COMPANY_IDS`] || "")
    .split(",").some((id) => id.trim()));
}
