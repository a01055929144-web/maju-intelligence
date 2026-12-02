
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ enabled: false }));
vi.mock("../lib/order-notification-count", () => ({ storeOrderHistoryV2Enabled: () => state.enabled }));
vi.mock("../components/store-order-receipt-action", () => ({ StoreOrderReceiptAction: () => <p>기존 수령 확인</p> }));
vi.mock("../components/order-delivery-photos", () => ({ OrderDeliveryPhotos: ({ audience }: { audience: string }) => <p>배송 사진 {audience}</p> }));
import { StoreOrderHistory } from "../components/store-order-history";
import { StoreOrderDetail } from "../components/orders/store-order-detail";
import { OrderListDetail } from "../components/orders/order-list-detail";

const order = {
  id: "synthetic-order", delivery_date: "2026-12-02", status: "delivered", known_total: 1000,
  submitted_at: "2026-12-01T00:00:00Z", has_market_price: false,
  lines: [{ id: "line", product_name: "합성 양파", specification: "1kg", sales_unit: "봉", quantity: 2, unit_price: 500, total_amount: 1000 }],
  document: { id: "synthetic-document", revision: 2, documentNumber: "합성 전표", totalAmount: 1000, lines: [],
    receipt: { status: "confirmed" as const, revision: 1, confirmedAt: "2026-12-01T00:00:00Z", memberName: "합성 점주" } },
  purchaseCost: "PRIVATE_PURCHASE_COST", internalMemo: "PRIVATE_COMPANY_MEMO",
};
const scope = { companyId: "synthetic-company", storeAccountId: "synthetic-store", deliveryPhotosEnabled: true };
beforeEach(() => { state.enabled = false; });
it("preserves the legacy table, wording, delivery steps and receipt revision when OFF", () => {
  const html = renderToStaticMarkup(<StoreOrderHistory {...scope} orders={[order]} />);
  expect(html).toContain("<table"); expect(html).toContain("주문 상세");
  expect(html).toContain("배송 단계"); expect(html).toContain("전표가 수정되어 다시 확인이 필요합니다.");
  expect(html).toContain("기존 수령 확인"); expect(html).toContain("배송 사진 store");
  expect(html).not.toContain("data-order-audience");
});
it("projects store cards and change badge without company-only data/actions", () => {
  state.enabled = true;
  const html = renderToStaticMarkup(<StoreOrderHistory {...scope} orders={[order]} />);
  expect(html).toContain('data-order-audience="store"'); expect(html).toContain('aria-expanded="false"');
  expect(html).toContain("변경됨"); expect(html).toContain("주문 상세");
  expect(html).not.toContain("<table"); expect(html).not.toMatch(/PRIVATE_|매입가|배송 출발|거래처 확인/);
  const detail = renderToStaticMarkup(<StoreOrderDetail {...scope} order={order} />);
  expect(detail).toContain("합성 양파"); expect(detail).toContain("기존 수령 확인");
  expect(detail).not.toMatch(/PRIVATE_|매입가|배송 출발|거래처 확인/);
});
it("has an empty-state next action and shares the same company/store detail container", () => {
  state.enabled = true;
  expect(renderToStaticMarkup(<StoreOrderHistory {...scope} orders={[]} />)).toContain("주문 링크에서 상품을 확인해 주세요.");
  const html = renderToStaticMarkup(<OrderListDetail audience="company" list={<p>목록</p>} detail={<p>상세</p>} onClose={() => undefined} title="주문 상세" />);
  expect(html).toContain('data-order-audience="company"'); expect(html).toContain('aria-label="주문 상세"');
});
