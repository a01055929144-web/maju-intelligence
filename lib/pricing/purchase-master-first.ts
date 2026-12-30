/** 서버에서만 읽고 페이지에는 해당 회사의 결과만 전달한다. */
export function purchaseMasterFirst(companyId: string) {
  return Boolean(companyId && process.env.FEATURE_PURCHASE_MASTER_FIRST_COMPANY_IDS
    ?.split(",").some(id => id.trim() === companyId));
}
