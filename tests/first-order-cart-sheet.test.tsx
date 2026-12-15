import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CartSheet } from "../components/storefront/first-order/cart-sheet";

const base = { lines: [{ key: "a:", name: "시험 품목", quantity: 2, sum: "2,000원" }], total: "2,000", estimate: false, error: "", busy: false, canSend: true, onClose: () => undefined, onSend: () => undefined, onBeforeLogin: () => undefined };

it("로그인 전: 카카오로 시작하고 보내기, 로그인 후: 주문 보내기", () => {
  const before = renderToStaticMarkup(<CartSheet {...base} login={{ enabled: true, companyId: "c", storeAccountId: "s" }} />);
  expect(before).toContain("카카오로 시작하고 주문 보내기");
  expect(before).toContain("시험 품목 ×2");
  expect(before).not.toContain("품목 요청사항");
  const after = renderToStaticMarkup(<CartSheet {...base} login={null} requests={{ values: {}, onChange: () => undefined }} />);
  expect(after).toContain("주문 보내기");
  expect(after).not.toContain("카카오로");
  expect(after).toContain("＋ 품목 요청사항");
});

it("카카오 로그인을 쓸 수 없으면 안내만 보인다", () => {
  const html = renderToStaticMarkup(<CartSheet {...base} login={{ enabled: false }} />);
  expect(html).not.toContain("카카오로 시작하고");
  expect(html).toContain("준비 중");
});
