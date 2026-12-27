import { describe, expect, it } from "vitest";
import { leadServerSearchParam, normalizeLeadServerSearch, shouldUseLeadServerSearch } from "../domains/lead/lead-search";

describe("12/27 리드 서버 검색", () => {
  it("필터에 섞이면 안 되는 문자를 빼고 2글자 미만은 쓰지 않는다", () => {
    expect(normalizeLeadServerSearch("  합성(식당),*  ")).toBe("합성 식당");
    expect(normalizeLeadServerSearch("가")).toBe("");
    expect(normalizeLeadServerSearch(undefined)).toBe("");
  });
  it("상호는 business_name, 숫자는 전화 뒷자리로 찾는다(or 조건 없음)", () => {
    expect(leadServerSearchParam("합성식당")).toBe(`business_name=ilike.${encodeURIComponent("*합성식당*")}`);
    expect(leadServerSearchParam("010-0000-1234")).toBe(`phone=ilike.${encodeURIComponent("*1234*")}`);
    expect(leadServerSearchParam("a")).toBe("");
    expect(leadServerSearchParam("합성,식당")).not.toContain(",");
  });
  it("받아 둔 리드가 전체보다 적을 때만 서버로 찾는다", () => {
    expect(shouldUseLeadServerSearch("합성", 1000, 6347)).toBe(true);
    expect(shouldUseLeadServerSearch("합성", 6, 6)).toBe(false);
    expect(shouldUseLeadServerSearch("가", 1000, 6347)).toBe(false);
  });
});
