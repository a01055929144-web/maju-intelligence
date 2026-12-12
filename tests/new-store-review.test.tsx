import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { elapsedLabel, firstOrderLinesText, matchChips, reviewFilterOf } from "../domains/order/new-store-review";
import { NewStoreReviewV2 } from "../components/partners/new-store-review-v2";

it("경과 시간·칩·품목 요약", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  expect(elapsedLabel("2026-12-07T10:00:00Z", now)).toBe("2시간 전");
  expect(matchChips("business_number")).toEqual(["사업자번호 같음"]);
  expect(matchChips("name_address")).toEqual(["상호 같음", "주소 같음"]);
  expect(firstOrderLinesText([{ name: "양파", spec: "15kg", quantity: 2 }], 4)).toContain("외 2개");
});

it("확인 필요는 첫 주문이 있는 매장만", () => {
  const items = [{ storeAccountId: "a" }, { storeAccountId: "b" }] as never[];
  const orders = { a: {} } as never;
  expect(reviewFilterOf(items, orders, "needs")).toHaveLength(1);
  expect(reviewFilterOf(items, orders, "registered")).toHaveLength(1);
});

it("화면 첫 렌더는 단계 칸을 보여 준다", () => {
  const html = renderToStaticMarkup(<NewStoreReviewV2 />);
  expect(html).toContain("새 매장 확인");
  expect(html).toContain("진행 단계");
});
