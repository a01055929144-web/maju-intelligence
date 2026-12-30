import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { FirstOrderCard } from "../app/dashboard/first-order-guide";
import type { OrderReadiness } from "../domains/dashboard/first-order";

const empty: OrderReadiness = { product: false, customer: false, territory: false, sheet: false, link: false, order: false };

it("준비 단계마다 회사나 외부 이동 주소를 덧붙이지 않고 다음 행동 하나만 제공한다", () => {
  const status = { ...empty };
  const destinations = {
    product: "/revenue/products",
    customer: "/customers/import?type=customer-master",
    territory: "/dashboard/settings/routes",
    sheet: "/revenue/pricing/documents",
    link: "/revenue/pricing/links",
    order: "/orders",
  } as const;
  for (const key of Object.keys(destinations) as Array<keyof OrderReadiness>) {
    const html = renderToStaticMarkup(<FirstOrderCard status={status} />);
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain(`href="${destinations[key]}"`);
    expect(html).toContain('aria-current="step"');
    status[key] = true;
  }
});

it("건너뛴 완료 단계는 접고 미확인은 확인 행동으로 보낸다", () => {
  const html = renderToStaticMarkup(<FirstOrderCard status={{ ...empty, product: null, sheet: true }} />);
  expect(html).toContain("상품 확인하기");
  expect(html).toContain("<details>");
  expect(html.split("<details>")[1]).toContain("단가표");
  expect(html.split("<details>")[0]).not.toContain("단가표");
});

it("주문 접수 전 준비 5개가 끝나면 내역으로만 이동한다", () => {
  const html = renderToStaticMarkup(<FirstOrderCard status={{ ...empty, product: true, customer: true, territory: true, sheet: true, link: true }} />);
  expect(html).toContain("주문 준비를 마쳤습니다");
  expect(html).toContain('href="/orders"');
  expect(html.match(/<a /g)).toHaveLength(1);
  expect(html).toContain("<summary");
});

it("첫 주문 후에도 확인된 단계만 펼칠 수 있고 이동은 주문 내역 하나다", () => {
  const html = renderToStaticMarkup(<FirstOrderCard status={{ ...empty, order: true, firstOrderId: "00000000-0000-4000-8000-000000000001" }} />);
  expect(html).toContain("첫 주문 완료");
  expect(html).toContain('href="/orders?orderId=00000000-0000-4000-8000-000000000001"');
  expect(html.match(/<a /g)).toHaveLength(1);
  expect(html).toContain("<summary");
  expect(html).not.toContain("상품 완료");
});

it("미설정 판매가가 있으면 다음 행동 하나를 판매가 탭으로 연결한다", () => {
  const html = renderToStaticMarkup(<FirstOrderCard status={{ ...empty, product: true, unpricedCount: 12 }} />);
  expect(html).toContain("12개");
  expect(html).toContain("판매가 정하기");
  expect(html).toContain('href="/revenue/pricing/catalog?view=prices"');
  expect(html.match(/<a /g)).toHaveLength(1);
});

it("회사 영업 링크는 첫 주문 전 공유 화면으로, 접수 뒤 주문 상세로 연결한다", () => {
  const status = { ...empty, product: true, customer: true, territory: true, sheet: true };
  const render = (input: OrderReadiness) => renderToStaticMarkup(<FirstOrderCard status={input} />);
  const blocked = render({ ...status, companySalesLink: "blocked" });
  expect(blocked).toContain("매장 가입이 꺼져");
  expect(blocked).not.toContain("링크 공유하기");
  const ready = render({ ...status, link: true, companySalesLink: "ready" });
  expect(ready).toContain("5/6 완료");
  expect(ready).toContain('href="/revenue/pricing/links"');
  expect(ready).toContain("회사 영업 링크 공유하기");
  expect(ready.match(/<a /g)).toHaveLength(1);
  const received = render({ ...status, link: true, companySalesLink: "ready", order: true, firstOrderId: "fixture" });
  expect(received).toContain('href="/orders?orderId=fixture"');
  expect(received).not.toContain("링크 공유하기");
});
