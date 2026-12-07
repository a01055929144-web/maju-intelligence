import { listStorePortalOrders, type StorePortalAccount } from "../../lib/store/07-store-portal";
import { getStoreAddress } from "../../lib/store/07-store-address-management";
import { cutoffLine, firstOrderStage } from "../../domains/order/first-order-rules";

/** R32 FO-3: 매장 홈 체크리스트에 필요한 값. 읽기만 한다. 주문한 적이 있으면 null(기존 홈 그대로). */
export type FirstOrderHome = {
  stage: "address" | "order"; allProductsHref: string | null; companyName: string; confirmed: boolean; phone: string | null; cutoffLine: string | null;
  document: { title: string; itemCount?: number; validUntil: string; canOrder: boolean; orderHref: string } | null;
};

export async function readFirstOrderHome(account: StorePortalAccount, today: string): Promise<FirstOrderHome | null> {
  try {
    const [address, orders] = await Promise.all([getStoreAddress(account), listStorePortalOrders(account)]);
    const stage = firstOrderStage({ hasAddress: Boolean(address?.address?.trim()), hasOrder: orders.length > 0 });
    if (!stage) return null;
    const document = account.documents.find(item => item.canOrder && item.href.startsWith("/store#")) ?? null;
    const orderHref = (document?.href ?? "").replace("/store#", "/store?view=order#") || account.catalogHref || "";
    let phone: string | null = null, line: string | null = null;
    const token = (document?.href ?? account.catalogHref ?? "").split("#")[1];
    if (token) try {
      const { readStorefront } = await import("../../lib/pricing/storefront");
      const storefront = await readStorefront(token);
      phone = storefront?.companyPhone ?? null;
      if (storefront?.canOrder && storefront.nextDeliveryDate) line = cutoffLine({ deliveryDate: storefront.nextDeliveryDate, policy: storefront.policy, today });
    } catch { /* 전화·마감 안내는 없어도 홈은 보인다 */ }
    return { stage, allProductsHref: account.catalogHref ?? null, companyName: account.companyName ?? "유통사", confirmed: account.relation?.confirmed ?? true, phone, cutoffLine: line,
      document: document ? { title: document.title, itemCount: document.itemCount, validUntil: document.validUntil, canOrder: document.canOrder, orderHref } : null };
  } catch { return null; }
}
