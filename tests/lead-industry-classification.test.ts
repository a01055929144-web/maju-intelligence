import { describe, expect, it } from "vitest";
import { classifyKakaoCategoryIndustry, classifyPermitLeadIndustry, resolveLeadIndustry, STANDARD_LEAD_INDUSTRIES } from "../domains/lead/industry-classification";

describe("permit lead industry classification", () => {
  it.each([
    ["말쑤기반찬 말쑤기식당", "한식"],
    ["봉래닭갈비", "한식"],
    ["어나더 도넛", "카페/디저트"],
    ["우형민 빠띠시에", "베이커리"],
    ["오혜린 출장부페", "뷔페/단체급식"],
    ["갤러리 타코8", "멕시코 음식"]
  ])("uses the business name when the government raw category is 기타: %s", (name, expected) => {
    expect(classifyPermitLeadIndustry("기타", name).primary).toBe(expected);
  });

  it.each(["중국식", "외국음식전문점(인도,태국등)", "횟집", "패밀리레스토랑", "기타"])(
    "keeps general-restaurant category in the sales target pool: %s",
    (industry) => expect(classifyPermitLeadIndustry(industry, "표본 매장").isTarget).toBe(true)
  );

  it.each([
    ["패밀리레스트랑", "양식"],
    ["푸드트럭", "프랜차이즈/배달"],
    ["출장조리", "뷔페/단체급식"]
  ])("accepts the remaining food-service variants: %s", (industry, expected) => {
    expect(classifyPermitLeadIndustry(industry, "표본 매장")).toMatchObject({
      primary: expected,
      isTarget: true
    });
  });

  it("still excludes clearly non-food businesses", () => {
    expect(classifyPermitLeadIndustry("기타", "테스트 공인중개사").isTarget).toBe(false);
  });

  it.each([
    ["일반음식점(양식)", "동네 카페", "카페/디저트"],
    ["일반음식점(양식)", "동네 베이커리", "베이커리"],
    ["외국음식전문점", "브라질 슈하스코", "브라질 음식"],
    ["외국음식전문점", "멕시칸 타코", "멕시코 음식"]
  ])("prefers a verified specialty over the broad permit category", (raw, name, expected) => {
    expect(classifyPermitLeadIndustry(raw, name).primary).toBe(expected);
  });
});


describe("Kakao category industry (2026-12-14, 카카오 > 인허가)", () => {
  it.each([
    ["음식점 > 한식 > 육류,고기", "한식"],
    ["음식점 > 술집 > 일본식주점", "주점"],
    ["음식점 > 일식 > 초밥,롤", "일식"],
    ["음식점 > 분식", "분식"],
    ["음식점 > 아시아음식 > 베트남음식", "아시아음식"],
    ["음식점 > 간식 > 제과,베이커리", "베이커리"],
    ["음식점 > 카페 > 커피전문점", "카페/디저트"],
    ["음식점 > 치킨", "프랜차이즈/배달"],
    ["음식점 > 양식 > 멕시칸", "멕시코 음식"],
    ["음식점 > 퓨전요리", "기타"]
  ])("%s → %s", (category, expected) => {
    expect(classifyKakaoCategoryIndustry(category)?.primary).toBe(expected);
  });

  it("does not judge non-restaurant Kakao categories", () => {
    expect(classifyKakaoCategoryIndustry("가정,생활 > 미용 > 체형관리")).toBeNull();
    expect(classifyKakaoCategoryIndustry("")).toBeNull();
  });

  it("always lands on the standard industry list", () => {
    for (const category of ["음식점 > 한식 > 육류,고기", "음식점 > 뷔페", "음식점 > 도시락", "음식점 > 무언가새로운것"]) {
      expect(STANDARD_LEAD_INDUSTRIES).toContain(classifyKakaoCategoryIndustry(category)?.primary);
    }
  });

  it.each([
    ["중국식", "표본 식당", "중식"],
    ["까페", "표본", "카페/디저트"],
    ["식육(숯불구이)", "표본", "한식"],
    ["정종/대포집/소주방", "표본", "주점"],
    ["김밥(도시락)", "표본", "분식"],
    ["호프/통닭", "표본", "주점"],
    ["외국음식전문점(인도,태국등)", "표본", "아시아음식"],
    ["일반조리판매", "표본", "기타"]
  ])("maps permit 업태 %s to a standard industry", (raw, name, expected) => {
    expect(classifyPermitLeadIndustry(raw, name).primary).toBe(expected);
  });

  it("prefers Kakao over the permit 업태 and falls back when Kakao is not a restaurant", () => {
    expect(resolveLeadIndustry({ kakaoCategoryName: "음식점 > 술집 > 호프,요리주점", permitRaw: "일식", businessName: "표본" })).toMatchObject({ primary: "주점", source: "kakao" });
    expect(resolveLeadIndustry({ kakaoCategoryName: "가정,생활 > 미용", permitRaw: "한식", businessName: "표본" })).toMatchObject({ primary: "한식", source: "permit" });
  });
});
