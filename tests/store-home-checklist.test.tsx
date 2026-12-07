import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { StoreHomeChecklist } from "../components/storefront/first-order/store-home-checklist";
import type { FirstOrderHome } from "../application/storefront/first-order-home";

const doc = { title: "시험 단가표", itemCount: 24, validUntil: "2099-12-31", canOrder: true, orderHref: "/store?view=order#x" };
const home = (over: Partial<FirstOrderHome>): FirstOrderHome => ({ stage: "order", allProductsHref: null, companyName: "시험유통", confirmed: true, phone: "0200000000", cutoffLine: "오늘 밤 11시까지 주문하면 내일 도착", document: doc, ...over });
const render = (h: FirstOrderHome, canManageAddress = true) => renderToStaticMarkup(<StoreHomeChecklist addressHref="/store?view=info#a" canManageAddress={canManageAddress} customerName="시험 매장" home={h} />);

it("배송지 전: 배송지 입력하기만 큰 버튼, 주문 버튼은 없다", () => {
  const html = render(home({ stage: "address" }));
  expect(html).toContain("배송지 입력하기");
  expect(html).toContain("배송지만 적으면");
  expect(html).not.toContain("받은 단가표로 주문하기");
});
it("배송지 전이라도 점주가 아니면 안내만 보인다", () => {
  expect(render(home({ stage: "address" }), false)).not.toContain("배송지 입력하기");
});
it("주문 전: 받은 단가표로 주문하기 · 단가표 카드 · 전화 · 마감 · 빈 내역", () => {
  const html = render(home({}));
  for (const text of ["받은 단가표로 주문하기", "시험유통 · 시험 단가표", "24개 품목 · 12월 31일까지", "시험유통에 물어보기", "오늘 밤 11시까지 주문하면 내일 도착", "아직 주문 내역이 없어요"]) expect(html).toContain(text);
  expect(html).not.toContain("확인 중이에요");
});
it("외식업 확인 대기면 회색 안내, 전화 번호가 없으면 전화 버튼이 없다", () => {
  const html = render(home({ confirmed: false, phone: null }));
  expect(html).toContain("유통사가 매장 정보를 확인 중이에요. 주문은 지금 미리 보낼 수 있어요.");
  expect(html).not.toContain("tel:");
});
it("주문 가능한 단가표가 없으면 전체 상품으로 주문하기, 그것도 없으면 요청 안내 + 전화", () => {
  const all = render(home({ document: null, allProductsHref: "/store?view=order#t" }));
  expect(all).toContain("전체 상품으로 주문하기");
  expect(all).not.toContain("받은 단가표로 주문하기");
  const none = render(home({ document: null }));
  expect(none).toContain("유통사에 단가표를 요청해 주세요");
  expect(none).toContain('href="tel:0200000000"');
  expect(render(home({ document: null, phone: null }))).not.toContain("tel:");
});
