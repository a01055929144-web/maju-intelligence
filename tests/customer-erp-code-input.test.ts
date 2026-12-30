import { describe, expect, it } from "vitest";
import { cleanErpCodeInput, isAutoProductCode } from "../domains/product/customer-erp-code";

describe("ERP 코드 한 번 등록", () => {
  it("자동 번호만 바꿀 수 있는 대상이다", () => {
    expect(isAutoProductCode("P-000231")).toBe(true);
    expect(isAutoProductCode("0238")).toBe(false);
    expect(isAutoProductCode(null)).toBe(false);
  });
  it("입력값을 정리하고 잘못된 값은 거절한다", () => {
    expect(cleanErpCodeInput(" 4158 ")).toEqual({ code: "4158" });
    expect(cleanErpCodeInput("A-12_3.4")).toEqual({ code: "A-12_3.4" });
    expect("error" in cleanErpCodeInput("")).toBe(true);
    expect("error" in cleanErpCodeInput("12 34")).toBe(true);
    expect("error" in cleanErpCodeInput("P-000999")).toBe(true);
    expect("error" in cleanErpCodeInput("x".repeat(31))).toBe(true);
  });
});
