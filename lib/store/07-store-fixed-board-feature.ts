import { isStoreMemberCompanyAllowlisted } from "./07-store-member-feature";

export function storeFixedOrderBoardEnabled(companyId: string) {
  return process.env.STORE_FIXED_ORDER_BOARD_ENABLED === "true" &&
    isStoreMemberCompanyAllowlisted(companyId) &&
    (process.env.FEATURE_STORE_FIXED_ORDER_BOARD_COMPANY_IDS || "").split(",").some(id => id.trim() === companyId);
}
