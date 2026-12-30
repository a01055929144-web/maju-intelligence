
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ enabled: false }));
vi.mock("../lib/order-notification-count", () => ({ storeOrderHistoryV2Enabled: () => state.enabled }));
vi.mock("../components/store-order-receipt-action", () => ({ StoreOrderReceiptAction: (props: {
  companyId: string; documentId: string; orderId: string; revision: number; storeAccountId: string;
}) => <p data-company-id={props.companyId} data-document-id={props.documentId} data-order-id={props.orderId}
  data-revision={props.revision} data-store-account-id={props.storeAccountId}>기존 수령 확인</p> }));
vi.mock("../components/order-delivery-photos", () => ({ OrderDeliveryPhotos: ({ audience }: { audience: string }) => <p>배송 사진 {audience}</p> }));
import { StoreOrderHistory } from "../components/store-order-history";
import { StoreOrderDetail } from "../components/orders/store-order-detail";
import { OrderListDetail } from "../components/orders/order-list-detail";

const order = {
  id: "synthetic-order", delivery_date: "2026-12-02", status: "delivered", known_total: 1000,
  submitted_at: "2026-12-01T00:00:00Z", has_market_price: false, request_memo: "뒷문 안쪽에 놓아 주세요.",
  lines: [{ id: "line", product_name: "합성 친환경 국내산 햇양파 아주 긴 상품 이름", specification: "1kg", sales_unit: "봉", quantity: 2, unit_price: 500, total_amount: 1000 }],
  document: { id: "synthetic-document", revision: 2, documentNumber: "합성 전표", totalAmount: 1000,
    lines: [{ id: "document-line", name: "합성 양파", specification: "1kg", unit: "봉", quantity: 2, unitPrice: 500, lineAmount: 1000 }],
    receipt: { status: "confirmed" as const, revision: 1, confirmedAt: "2026-12-01T00:00:00Z", memberName: "합성 점주" } },
  purchaseCost: "PRIVATE_PURCHASE_COST", internalMemo: "PRIVATE_COMPANY_MEMO",
};
const scope = { companyId: "synthetic-company", storeAccountId: "synthetic-store", deliveryPhotosEnabled: true };
beforeEach(() => { state.enabled = false; });
it("shows only the server-projected item-added notice and its occurrence time in the current detail", () => {
  const changedOrder = { ...order, changeNotice: { type: "item_added" as const, occurredAt: "2026-12-03T06:07:00Z" } };
  const html = renderToStaticMarkup(<StoreOrderDetail {...scope} order={changedOrder} />);
  expect(html).toContain('aria-label="품목 추가 안내"');
  expect(html).toContain("유통사가 주문에 품목을 추가했습니다.");
  expect(html).toContain('<time dateTime="2026-12-03T06:07:00Z">26. 12. 3. 오후 3:07</time>');
  expect(html).toContain("아래 품목과 수량을 확인해 주세요.");
  expect(html).toContain("합성 양파");
  expect(html).not.toMatch(/PRIVATE_|읽음|알림 보내기/);
  expect(renderToStaticMarkup(<StoreOrderDetail {...scope} order={order} />)).not.toContain('aria-label="품목 추가 안내"');
});
it("preserves the legacy table, wording, delivery steps and receipt revision when OFF", () => {
  const html = renderToStaticMarkup(<StoreOrderHistory {...scope} orders={[order]} />);
  expect(html).toContain("<table"); expect(html).toContain("주문 상세");
  expect(html).toContain('data-order-status="delivered"');
  expect(html).toContain("배송 단계"); expect(html).toContain("전표가 수정되어 다시 확인이 필요합니다.");
  expect(html).toContain("기존 수령 확인"); expect(html).toContain("배송 사진 store");
  expect(html).not.toContain("data-order-audience");
});
it("projects store cards and change badge without company-only data/actions", () => {
  state.enabled = true;
  const html = renderToStaticMarkup(<StoreOrderHistory {...scope} orders={[order]} />);
  expect(html).toContain('data-order-audience="store"'); expect(html).toContain('aria-expanded="false"');
  expect(html).toContain('data-order-status="delivered"');
  expect(html).toContain("변경됨"); expect(html).toContain("주문 상세"); expect(html).toContain("배송일"); expect(html).toContain("품목");
  expect(html).not.toContain("<table"); expect(html).not.toMatch(/PRIVATE_|매입가|배송 출발|거래처 확인/);
  const detail = renderToStaticMarkup(<StoreOrderDetail {...scope} order={order} />);
  expect(detail).toContain("합성 친환경 국내산 햇양파 아주 긴 상품 이름"); expect(detail).toContain("요청 사항"); expect(detail).toContain("뒷문 안쪽에 놓아 주세요."); expect(detail).toContain("2 봉"); expect(detail).toContain("기존 수령 확인");
  expect(detail).toContain('data-company-id="synthetic-company"'); expect(detail).toContain('data-store-account-id="synthetic-store"');
  expect(detail).toContain('data-order-id="synthetic-order"'); expect(detail).toContain('data-document-id="synthetic-document"'); expect(detail).toContain('data-revision="2"');
  expect(detail).not.toMatch(/PRIVATE_|매입가|배송 출발|거래처 확인/);
});
it("has an empty-state next action and shares the same company/store detail container", () => {
  state.enabled = true;
  expect(renderToStaticMarkup(<StoreOrderHistory {...scope} orders={[]} />)).toContain("주문 링크에서 상품을 확인해 주세요.");
  const html = renderToStaticMarkup(<OrderListDetail audience="company" list={<p>목록</p>} detail={<p>상세</p>} onClose={() => undefined} title="주문 상세" />);
  expect(html).toContain('data-order-audience="company"'); expect(html).toContain('aria-label="주문 상세"');
});

it("인쇄에서 요청 메모와 수령자 메모·입력을 제외하고 전표를 유지한다", () => {
  for (const revision of [1, 2]) {
    const sample = { ...order, request_memo: "SYNTHETIC_CONTACT", document: { ...order.document,
      receipt: { ...order.document.receipt, revision, memo: "SYNTHETIC_RECEIPT" } } };
    const html = renderToStaticMarkup(<StoreOrderDetail {...scope} order={sample} />);
    expect(html).toContain("SYNTHETIC_CONTACT");
    expect(html).toContain(revision === 2 ? "SYNTHETIC_RECEIPT" : "기존 수령 확인");
    expect(html).toContain('aria-label="요청 사항" class="print:hidden');
    expect(html).toContain(revision === 2 ? '<p class="print:hidden rounded-lg' : '<div class="print:hidden">');
    expect(html).toContain('aria-label="거래명세서"');
    expect(html).toContain("전표 합계");
  }
});
