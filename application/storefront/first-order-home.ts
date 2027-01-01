import { listStorePortalOrders, type StorePortalAccount, type StorePortalOrder } from "../../lib/store/07-store-portal";
import { getStoreAddress } from "../../lib/store/07-store-address-management";
import { cutoffLine, firstOrderStage } from "../../domains/order/first-order-rules";

/** R32 FO-3: 매장 홈 체크리스트에 필요한 값. 읽기만 한다. 주문한 적이 있으면 null(기존 홈 그대로). */
export type FirstOrderHome = {
  stage: "address" | "order"; companyName: string; confirmed: boolean; phone: string | null; cutoffLine: string | null; catalogHref: string | null;
  document: { title: string; itemCount?: number; validUntil: string; canOrder: boolean; orderHref: string } | null;
};

type HomeReads = {
  orders?: readonly StorePortalOrder[];
  schedule?: Promise<Awaited<ReturnType<typeof import("../../lib/pricing/storefront").readStorefront>>>;
};

export async function readFirstOrderHome(account: StorePortalAccount, today: string, reads: HomeReads = {}): Promise<FirstOrderHome | null> {
  if (reads.orders?.length) return null;
  try {
    const [address, orders] = await Promise.all([getStoreAddress(account), reads.orders ?? listStorePortalOrders(account)]);
    const stage = firstOrderStage({ hasAddress: Boolean(address?.address?.trim()), hasOrder: orders.length > 0 });
    if (!stage) return null;
    const document = account.documents.find(item => item.canOrder && item.href.startsWith("/store#")) ?? null;
    const orderHref = (document?.href ?? "").replace("/store#", "/store?view=order#") || account.catalogHref || "";
    let phone: string | null = null, line: string | null = null;
    const token = (document?.href ?? account.catalogHref ?? "").split("#")[1];
    if (token) try {
      const storefront = await (reads.schedule ?? import("../../lib/pricing/storefront").then(m => m.readStorefront(token)));
      phone = storefront?.companyPhone ?? null;
      if (storefront?.canOrder && storefront.nextDeliveryDate) line = cutoffLine({ deliveryDate: storefront.nextDeliveryDate, policy: storefront.policy, today });
    } catch { /* 전화·마감 안내는 없어도 홈은 보인다 */ }
    return { stage, companyName: account.companyName ?? "유통사", confirmed: account.relation?.confirmed ?? true, phone, cutoffLine: line, catalogHref: account.catalogHref ?? null,
      document: document ? { title: document.title, itemCount: document.itemCount, validUntil: document.validUntil, canOrder: document.canOrder, orderHref } : null };
  } catch { return null; }
}
