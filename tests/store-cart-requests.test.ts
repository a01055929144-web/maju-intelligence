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
