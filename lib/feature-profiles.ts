/**
 * 기능 묶음(12/28 대표 결정 "설정 하나에 회사 ID를 넣으면 제이에스리테일과 같은 기능이 켜지게, 돈 기능은 따로").
 *
 * 지금 기능 스위치는 `*_COMPANY_IDS` 환경값 140여 개에 회사 ID를 하나씩 붙이는 구조다. 고객사가 늘 때마다
 * 140번 고치는 대신, 기준 회사(FEATURE_PROFILE_REFERENCE_COMPANY_ID)가 켜 둔 스위치를 묶음 단위로 물려받는다.
 *
 * - FEATURE_PROFILE_STANDARD_COMPANY_IDS: 돈 기능을 뺀 전부(영업·가격·매장 주문·배송·관리)
 * - FEATURE_PROFILE_<SALES|PRICING|STORE|DELIVERY|ADMIN>_COMPANY_IDS: 그 묶음만
 * - FEATURE_PROFILE_MONEY_COMPANY_IDS: 돈 기능(입금·정산 계좌·전표·결제 상태). 대표 승인 뒤에만
 * - excluded 묶음(회사 전용·실험·민감 읽기)은 절대 물려주지 않는다 — 회사별 환경값에 직접 넣어야 한다.
 *
 * 서버가 시작될 때(instrumentation) 한 번 환경값을 펼쳐 넣으므로 기존 스위치 코드는 바뀌지 않는다.
 * 기본 OFF: 묶음 환경값이 없으면 아무것도 바뀌지 않는다.
 */

export type FeatureSwitchGroup = "sales" | "pricing" | "store" | "delivery" | "admin" | "money" | "excluded";

export const FEATURE_GROUP_LABELS: Record<FeatureSwitchGroup, string> = {
  sales: "영업·리드", pricing: "상품·가격·단가표", store: "매장 앱·주문 접수", delivery: "배송",
  admin: "관리", money: "돈(입금·정산·전표)", excluded: "회사 전용·실험(물려주지 않음)"
};

// 검토된 분류다. 새 *_COMPANY_IDS 스위치를 만들면 여기에 넣어야 테스트(tests/feature-profiles.test.ts)가 통과한다.
export const FEATURE_SWITCH_GROUPS = {
  FEATURE_COMPANY_DATA_RESET: "excluded",
  BUSINESS_DOCUMENT_CANCELLATION: "money",
  CUSTOMER_MANUAL_COORDINATE_ENABLED: "sales",
  DOCUMENT_SHARE_BRANDING: "pricing",
  ERP_FILE_INGEST: "pricing",
  ERP_ORDER_DOCUMENTS: "money",
  FEATURE_ACCOUNT_LOGIN_V2: "excluded",
  FEATURE_ADMIN_DISTRIBUTOR_INDUSTRIES: "excluded",
  FEATURE_ADMIN_STORE_CONNECTION: "admin",
  FEATURE_ADMIN_STORE_MANAGEMENT: "admin",
  FEATURE_ADMIN_TEST_ORDER_DELETE: "excluded",
  FEATURE_CATALOG_PRICE_VISIBILITY: "pricing",
  FEATURE_COMMON_CATEGORY_MAPPING: "pricing",
  FEATURE_COMPANY_DOCUMENTS: "pricing",
  FEATURE_COMPANY_FIELD_DEFINITIONS: "sales",
  FEATURE_COMPANY_LINK_UNIFY: "pricing",
  FEATURE_COMPANY_LOGO: "pricing",
  FEATURE_COMPANY_MOBILE_V1: "sales",
  FEATURE_COMPANY_RECONTACT_RULES: "sales",
  FEATURE_COMPANY_SALES_LINK: "pricing",
  FEATURE_CUSTOMER_FIXED_ITEMS: "pricing",
  FEATURE_CUSTOMER_ITEMS_IMPORT: "pricing",
  FEATURE_CUSTOMER_LEAD_LINK: "sales",
  FEATURE_CUSTOMER_ORDER_DELIVERY_STATUS: "delivery",
  FEATURE_DELIVERY_OPS_ONE_PAGE: "delivery",
  FEATURE_DELIVERY_ORDER_PHOTOS: "delivery",
  FEATURE_DELIVERY_ROUTE_IMPORT: "delivery",
  FEATURE_DISTRIBUTOR_SALES: "excluded",
  FEATURE_DOCUMENT_ORDER_FOOTER: "pricing",
  FEATURE_DOCUMENT_QR_DISPLAY: "pricing",
  FEATURE_DRIVER_RECEIPT_WORKFLOW: "delivery",
  FEATURE_DRIVER_RUN_EXPERIENCE: "delivery",
  FEATURE_DRIVER_SALES_STOPS: "sales",
  FEATURE_ERP_ORDER_DOCUMENTS: "money",
  FEATURE_FIELD_CONTACT_V1: "sales",
  FEATURE_FIELD_RECORDS: "sales",
  FEATURE_FIRST_ORDER_V2: "store",
  FEATURE_IMPORT_ROW_EDITOR: "pricing",
  FEATURE_LANDING_V1: "sales",
  FEATURE_LEAD_BULK_ENRICHMENT: "sales",
  FEATURE_LEAD_CONTACT_PHONES: "sales",
  FEATURE_LEAD_FAVORITES: "sales",
  FEATURE_LEAD_KAKAO_INDUSTRY: "sales",
  FEATURE_LEAD_LINK_REVIEWS: "sales",
  FEATURE_LEAD_NEW_STORE_PRIORITY: "sales",
  FEATURE_LEAD_SEMAS_ENRICH: "sales",
  FEATURE_LEAD_VISIT_MATERIALS: "sales",
  FEATURE_LEAD_VISIT_NEEDED_PRIORITY: "sales",
  FEATURE_MARGIN_TEMPLATES: "pricing",
  FEATURE_MOBILE_SALES_PHOTO_REQUIRED: "sales",
  FEATURE_MOBILE_SHELL_V2: "sales",
  FEATURE_NEW_STORE_CUSTOMER_REVIEW: "sales",
  FEATURE_NEW_STORE_REVIEW_V2: "sales",
  FEATURE_ORDER_LINE_REQUESTS: "store",
  FEATURE_ORDER_LIST_EXPORT: "store",
  FEATURE_ORDER_LIVE_UPDATES: "store",
  FEATURE_ORDER_QUANTITY_STEPPER: "store",
  FEATURE_ORDER_RECEIPT_DRAFT: "money",
  FEATURE_ORDER_WEB_PUSH: "store",
  FEATURE_PARTNER_CONTACTS_V2: "sales",
  FEATURE_PARTNER_PAYMENTS: "money",
  FEATURE_PARTNER_PAYMENT_ALLOCATION: "money",
  FEATURE_PARTNER_REGISTRATION: "sales",
  FEATURE_PREOPENING: "store",
  FEATURE_PRICE_EXPLANATION: "pricing",
  FEATURE_PARTNER_COLLECTION: "money",
  FEATURE_PARTNER_SETTLEMENT: "money",
  FEATURE_PARTNER_NETWORK: "sales",
  FEATURE_PRICING: "pricing",
  FEATURE_PRODUCT_CATEGORIES: "pricing",
  FEATURE_PRODUCT_IMPORT_AUDIT_V2: "pricing",
  FEATURE_PRODUCT_IMPORT_TARGETS: "pricing",
  FEATURE_PRODUCT_INVENTORY_HISTORY: "pricing",
  FEATURE_PRODUCT_MASTER_IMPORT: "pricing",
  FEATURE_PRODUCT_ORDER_CUTOFF: "pricing",
  FEATURE_PRODUCT_SOLD_OUT: "pricing",
  FEATURE_PROMOTION_AUDIENCE: "pricing",
  FEATURE_PUBLIC_DOCUMENT_ORDER_GUIDANCE: "pricing",
  FEATURE_PUBLIC_DOCUMENT_SHOPPING: "pricing",
  FEATURE_PURCHASE_COST_BATCH: "pricing",
  FEATURE_PURCHASE_COST_DATE_V2: "pricing",
  FEATURE_PURCHASE_DOCUMENTS: "money",
  FEATURE_PURCHASE_HISTORY_ONLY_DEFAULT: "pricing",
  FEATURE_PURCHASE_IMPORT_CHECKLIST_V2: "pricing",
  FEATURE_PURCHASE_MASTER_FIRST: "pricing",
  FEATURE_PURCHASE_IMPORT_RECOVERY: "pricing",
  FEATURE_PURCHASE_UPLOAD_ALERT: "pricing",
  FEATURE_ROUTE_SALES_STOPS: "sales",
  FEATURE_STAGE_D_ORDER_COMPLETION: "store",
  FEATURE_STAGE_D_ORDER_IDS: "store",
  FEATURE_STORE_ACCESS_PASSWORD_READ: "excluded",
  FEATURE_STORE_AUTO_ORDER: "excluded",
  FEATURE_STORE_BUSINESS_IDENTITY: "store",
  FEATURE_STORE_CATALOG_LINK: "pricing",
  FEATURE_STORE_COSTS: "pricing",
  FEATURE_STORE_CUSTOMER_STAFF_INVITES: "store",
  FEATURE_STORE_FIXED_ORDER_BOARD: "store",
  FEATURE_STORE_GRADES: "pricing",
  FEATURE_STORE_HOME_V2: "store",
  FEATURE_CRM_SUBJECTS: "excluded",
  FEATURE_STORE_INQUIRY: "sales",
  FEATURE_STORE_LINE_REQUESTS: "store",
  FEATURE_STORE_MEMBER_ADDRESS: "store",
  FEATURE_STORE_MEMBER_SESSION: "store",
  FEATURE_STORE_MOBILE_COMMON: "store",
  FEATURE_STORE_MOBILE_ORDER_PAGES: "store",
  FEATURE_STORE_ONE_ORDER_PER_DAY: "store",
  FEATURE_STORE_ORDERING: "store",
  FEATURE_STORE_ORDER_ADDRESS_VERIFICATION: "delivery",
  FEATURE_STORE_ORDER_BUNDLES: "store",
  FEATURE_STORE_ORDER_HISTORY: "store",
  FEATURE_STORE_ORDER_HISTORY_V2: "store",
  FEATURE_STORE_ORDER_RECIPES: "store",
  FEATURE_STORE_PAYMENT_STATUS: "money",
  FEATURE_STORE_PHONE_LINK: "store",
  FEATURE_STORE_PORTAL_SOURCE_DOCUMENTS: "pricing",
  FEATURE_STORE_PRICE_SEARCH: "pricing",
  FEATURE_STORE_PRICE_VISIBILITY: "pricing",
  FEATURE_STORE_PROFILE_CHANGE_NOTIFICATIONS: "store",
  FEATURE_STORE_PROFILE_DELIVERY: "store",
  FEATURE_STORE_PROFILE_INVITATIONS: "store",
  FEATURE_STORE_PROFILE_SETTINGS: "store",
  FEATURE_STORE_PUBLIC_OWNER_BASE_ADDRESS: "store",
  FEATURE_STORE_PUBLIC_OWNER_DELIVERY: "delivery",
  FEATURE_STORE_PUBLIC_OWNER_ONBOARDING: "store",
  FEATURE_STORE_RECEIVED_DOCUMENTS_HOME: "pricing",
  FEATURE_STORE_RECEIVED_ORDER_HOME: "store",
  FEATURE_STORE_RELATION_HOME: "store",
  FEATURE_STORE_SETTLEMENT_ACCOUNT: "money",
  STORE_ADS: "money",
  STORE_OWNER_ALERT: "excluded", // RPC 승인 후 명시적으로 허용한 회사에서만 사용
  FEATURE_STORE_SHARED_CART: "store",
  FEATURE_STORE_SIGNUP_LEAD_V2: "sales",
  FEATURE_STORE_SIGNUP_LINK: "store",
  HOLD_MODULES_ENABLED: "excluded",
  INDUSTRY_BASKETS: "pricing",
  LEAD_DOCUMENT_SHARING: "sales",
  LEAD_WORKSPACE_V2_ENABLED: "sales",
  ORDER_FULFILLMENT: "delivery",
  PRICING_DOCUMENT_EXTENSION: "pricing",
  PRICING_DOCUMENT_FOOTER_FORMAT: "pricing",
  PRICING_DOCUMENT_OFFLINE_FLYER: "pricing",
  PRICING_DOCUMENT_VAT: "pricing",
  PURCHASE_RECEIPT_CORRECTIONS: "pricing",
  QUOTE_ACCEPTANCE: "pricing",
  SALES_AREA_DELIVERY_SYNC_ENABLED: "delivery",
  SHORT_SHARE_LINKS: "pricing",
  STORE_LINK_DETAIL: "store",
  STORE_ORDER_CUTOFF_GUIDANCE: "store",
  STORE_ORDER_DELIVERY: "delivery",
  STORE_ORDER_DETAIL: "store",
  STORE_OUTSIDE_SHEET: "excluded",
  STORE_PROMOTION_AVAILABILITY: "store",
  STORE_SIGNUP_INCOMPLETE_REVIEW: "sales",
  STRUCTURED_FIELD_RECORDS_ENABLED: "sales",
} as const satisfies Record<string, FeatureSwitchGroup>;

export type FeatureSwitchName = keyof typeof FEATURE_SWITCH_GROUPS;

const PROFILE_PREFIX = "FEATURE_PROFILE_";
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const list = (value: string | undefined) => (value || "").split(",").map((id) => id.trim()).filter(Boolean);

export type FeatureProfileSnapshot = {
  /** 관리자 화면에서 지정한 기준 회사(company_feature_profiles.is_reference). 없으면 환경값을 본다. */
  reference?: string | null;
  /** 회사별 물려받는 묶음(company_feature_profiles.groups). */
  groups?: Record<string, readonly FeatureSwitchGroup[]>;
};

/** 그 회사가 물려받는 묶음들. 관리자 화면 값 + (옛) 환경값. 돈 묶음은 따로 있어야만 들어간다. */
export function profileGroupsFor(companyId: string, env: Record<string, string | undefined>, snapshot: FeatureProfileSnapshot = {}): Set<FeatureSwitchGroup> {
  const groups = new Set<FeatureSwitchGroup>((snapshot.groups?.[companyId] || []).filter((group) => group !== "excluded"));
  if (list(env[`${PROFILE_PREFIX}STANDARD_COMPANY_IDS`]).includes(companyId)) {
    for (const group of ["sales", "pricing", "store", "delivery", "admin"] as const) groups.add(group);
  }
  for (const group of ["sales", "pricing", "store", "delivery", "admin", "money"] as const) {
    if (list(env[`${PROFILE_PREFIX}${group.toUpperCase()}_COMPANY_IDS`]).includes(companyId)) groups.add(group);
  }
  return groups;
}

/** 묶음을 펼쳐 각 스위치 환경값에 회사 ID를 붙인 새 값만 돌려준다(입력은 바꾸지 않음). */
export function expandFeatureProfiles(env: Record<string, string | undefined>, snapshot: FeatureProfileSnapshot = {}): Record<string, string> {
  const reference = (snapshot.reference || env[`${PROFILE_PREFIX}REFERENCE_COMPANY_ID`] || "").trim();
  if (!ID.test(reference)) return {};
  const companies = new Set<string>(Object.keys(snapshot.groups || {}).filter((id) => ID.test(id) && id !== reference));
  for (const [key, value] of Object.entries(env)) {
    if (key.startsWith(PROFILE_PREFIX) && key.endsWith("_COMPANY_IDS")) list(value).forEach((id) => { if (ID.test(id) && id !== reference) companies.add(id); });
  }
  if (!companies.size) return {};
  const changes: Record<string, string> = {};
  for (const [name, group] of Object.entries(FEATURE_SWITCH_GROUPS) as Array<[FeatureSwitchName, FeatureSwitchGroup]>) {
    // 상담 과금은 대표가 개별 승인한 회사만 허용한다. 돈 묶음에도 자동 전파하지 않는다.
    if (group === "excluded" || name === "STORE_ADS") continue;
    const key = `${name}_COMPANY_IDS`;
    const current = list(env[key]);
    if (!current.includes(reference)) continue; // 기준 회사가 안 켠 스위치(실험 중)는 물려주지 않는다.
    const add = Array.from(companies).filter((id) => profileGroupsFor(id, env, snapshot).has(group) && !current.includes(id));
    if (add.length) changes[key] = [...current, ...add].join(",");
  }
  return changes;
}

/** 묶음별로 기준 회사가 켠 스위치 수(관리자 화면 안내용). */
export function referenceSwitchCounts(env: Record<string, string | undefined>, reference: string) {
  const counts: Record<FeatureSwitchGroup, number> = { sales: 0, pricing: 0, store: 0, delivery: 0, admin: 0, money: 0, excluded: 0 };
  for (const [name, group] of Object.entries(FEATURE_SWITCH_GROUPS) as Array<[FeatureSwitchName, FeatureSwitchGroup]>) {
    if (list(env[`${name}_COMPANY_IDS`]).includes(reference)) counts[group] += 1;
  }
  return counts;
}
