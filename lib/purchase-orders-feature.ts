export function purchaseOrdersEnabled(companyId: string) {
  return Boolean(companyId && process.env.PURCHASE_ORDERS_COMPANY_IDS?.split(",").some(id => id.trim() === companyId));
}
