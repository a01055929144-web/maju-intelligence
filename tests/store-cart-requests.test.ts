import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, test } from "vitest";
import { composeLineRequest, composeOrderMemo, lineRequestOtherLimit, parseLineRequest, splitOrderMemo } from "../domains/order/line-request-presets";
import { LineRequestField } from "../components/storefront/line-request-field";

describe("12/15 장바구니 요청사항", () => {
  test("뱃지와 기타를 50자 한 줄로 합치고 다시 나눈다", () => {
    const value = composeLineRequest(["낱개 포장", "작은 것"], "꼭 국산");
    expect(value).toBe("작은 것 · 낱개 포장 · 꼭 국산");
    expect(parseLineRequest(value)).toEqual({ tags: ["작은 것", "낱개 포장"], other: "꼭 국산" });
    expect(composeLineRequest([], "가".repeat(80))).toHaveLength(50);
    expect(lineRequestOtherLimit(["작은 것"])).toBe(50 - "작은 것".length - 3);
  });
  test("입력 중 띄어쓰기를 지우지 않는다", () => {
    expect(composeLineRequest(["큰 것"], "꼭 ")).toBe("큰 것 · 꼭 ");
    expect(parseLineRequest("큰 것 · 꼭 ").other).toBe("꼭 ");
  });
  test("배송 요청사항과 신규 상품 문의를 한 메모로 합치고 다시 나눈다", () => {
    const memo = composeOrderMemo("뒷문", "생크림 1L");
    expect(memo).toBe("뒷문\n[신규 상품 문의] 생크림 1L");
    expect(splitOrderMemo(memo)).toEqual({ delivery: "뒷문", inquiry: "생크림 1L" });
    expect(composeOrderMemo("뒷문", " ")).toBe("뒷문");
    expect(splitOrderMemo("그냥 메모")).toEqual({ delivery: "그냥 메모", inquiry: "" });
  });
  test("품목 요청 뱃지와 기타 칸이 그려진다", () => {
    const html = renderToStaticMarkup(createElement(LineRequestField, { name: "계란", value: "작은 것", onChange: () => undefined }));
    expect(html).toContain('aria-label="계란 품목 요청사항"');
    expect(html).toMatch(/aria-pressed="true"[^>]*>작은 것</);
    expect(html).toContain('aria-label="계란 기타 요청"');
  });
});

describe("12/15 최근 요청 다시 고르기", () => {
  const orders = [
    { requestMemo: "뒷문에 두세요\n[신규 상품 문의] 생크림", lines: [{ product_id: "a", line_memo: "작은 것" }, { product_id: "b", line_memo: "낱개 포장" }] },
    { requestMemo: "뒷문에 두세요", lines: [{ product_id: "a", line_memo: "꼭 국산" }, { product_id: "c", line_memo: null }] },
    { requestMemo: "7시 전 도착", lines: [] },
  ];
  test("배송 요청사항은 최신 순·중복 없이, 신규 상품 문의는 빼고", async () => {
    const { recentDeliveryRequests } = await import("../domains/order/line-request-presets");
    expect(recentDeliveryRequests(orders)).toEqual(["뒷문에 두세요", "7시 전 도착"]);
  });
  test("품목 요청사항은 같은 품목 먼저, 모자라면 다른 품목 것으로", async () => {
    const { recentLineRequests } = await import("../domains/order/line-request-presets");
    const recent = recentLineRequests(orders);
    expect(recent("a")).toEqual(["작은 것", "꼭 국산", "낱개 포장"]);
    expect(recent("z")).toEqual(["작은 것", "낱개 포장", "꼭 국산"]);
  });
  test("최근 요청 뱃지가 그려진다", () => {
    const html = renderToStaticMarkup(createElement(LineRequestField, { name: "계란", value: "", onChange: () => undefined, recent: ["작은 것으로"] }));
    expect(html).toContain('aria-label="계란 최근 요청"');
    expect(html).toContain(">작은 것으로<");
  });
});
