import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { FirstOrderPicker, type FirstOrderLine } from "../components/storefront/first-order/first-order-picker";

const lines: FirstOrderLine[] = [
  { key: "a:", name: "시험 품목 A", spec: "1kg", unit: "kg", category: "채소", taxType: "exempt", unitPrice: 1000, priceIncludesTax: false, isMarketPrice: false, productCutoff: { daysBefore: 1, time: "14:00" } },
  { key: "b:", name: "시험 품목 B", spec: "2L", unit: "병", category: "공산", taxType: "taxable", unitPrice: 1100, priceIncludesTax: true, isMarketPrice: false },
];
const props = {
  companyName: "시험유통", title: "시험 단가표", lines, cart: { "a:": 2 }, busy: false, pricesVisible: true,
  subtotal: 2000, total: 2000, estimate: false, count: 1,
  policy: { weekdays: [1], cutoffDaysBefore: 1 as const, cutoffTime: "23:00", minimumAmount: 5000, minimumPolicy: "block" as const, deliveryFee: 0, holidays: [] },
  deliveryDate: "2026-12-08", today: "2026-12-07", onChange: () => undefined, onConfirm: () => undefined,
};

it("배지·최소 금액 안내·하단 버튼을 보여 준다", () => {
  const html = renderToStaticMarkup(<FirstOrderPicker {...props} phone="02-000-0000" />);
  expect(html).toContain("선주문 · 전날 14시");
  expect(html).toContain("면세");
  expect(html).toContain("3,000원 더 담으면 배송돼요");
  expect(html).toContain("1개 담음 · 확인하기");
  expect(html).toContain('href="tel:02-000-0000"');
  expect(html).toContain("시험유통이 보낸 단가표");
});

it("회사 대표 번호가 없으면 전화 버튼을 숨긴다", () => {
  expect(renderToStaticMarkup(<FirstOrderPicker {...props} phone={null} />)).not.toContain("tel:");
});
