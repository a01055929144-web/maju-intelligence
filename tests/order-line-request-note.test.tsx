import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { OrderLineRequestNote } from "../components/orders/order-line-request-note";

it("does not add an empty request or claim a source when optional metadata is absent", () => {
  expect(renderToStaticMarkup(<OrderLineRequestNote />)).toBe("");
  expect(renderToStaticMarkup(<OrderLineRequestNote memo="  " memoKind="store_request" memoTags={[]} />)).toBe("");
  const html = renderToStaticMarkup(<OrderLineRequestNote memo="합성 직원 메모" />);
  expect(html).toContain("합성 직원 메모"); expect(html).not.toContain("매장 요청");
});
it("reuses the saved request/tags formatter and labels only the explicit store source", () => {
  const html = renderToStaticMarkup(<OrderLineRequestNote memo="작은 것으로 부탁
대체하지 말아 주세요." memoKind="store_request" memoTags={["대체 불가"]} />);
  expect(html).toContain("매장 요청"); expect(html).toContain("[대체 불가]");
  expect(html).toContain("작은 것으로 부탁"); expect(html).toContain("대체하지 말아 주세요.");
  expect(html).toContain("whitespace-pre-wrap"); expect(html).toContain("break-words");
});
it("keeps saved request text as text, including markup-like input", () => {
  const html = renderToStaticMarkup(<OrderLineRequestNote memo={'<script>synthetic()</script>'} memoKind="store_request" />);
  expect(html).toContain("&lt;script&gt;synthetic()&lt;/script&gt;"); expect(html).not.toContain("<script>");
});
