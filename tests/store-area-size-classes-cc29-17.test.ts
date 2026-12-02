import { describe, expect, it } from "vitest";
import {
  classifyStoreArea, formatStoreArea, formatStoreAreaSizeClass, getStoreAreaSizeClassBounds, isStoreAreaInClasses,
  legacyStoreAreaRangeToClasses, parseStoreAreaClassList, STORE_AREA_SIZE_CLASSES
} from "../domains/lead/store-area";

describe("classifyStoreArea — 아래 포함, 위 미포함", () => {
  it("boundary values land on the upper class", () => {
    expect(classifyStoreArea(33.05)).toBe("xs");
    expect(classifyStoreArea(33.06)).toBe("s");
    expect(classifyStoreArea(66.11)).toBe("s");
    expect(classifyStoreArea(66.12)).toBe("m");
    expect(classifyStoreArea(99.16)).toBe("m");
    expect(classifyStoreArea(99.17)).toBe("ml");
    expect(classifyStoreArea(165.28)).toBe("ml");
    expect(classifyStoreArea(165.29)).toBe("l");
    expect(classifyStoreArea(330.57)).toBe("l");
    expect(classifyStoreArea(330.58)).toBe("xl");
  });
  it("missing, zero, negative or absurd values are unknown", () => {
    for (const value of [undefined, null, 0, -5, Number.NaN, 200_000]) expect(classifyStoreArea(value as number | null | undefined)).toBe("unknown");
  });
  it("the six classes cover the range with the table's square-meter bounds", () => {
    expect(STORE_AREA_SIZE_CLASSES.map((item) => item.value)).toEqual(["xs", "s", "m", "ml", "l", "xl"]);
    expect(getStoreAreaSizeClassBounds("s")).toEqual({ min: 33.06, max: 66.12 });
    expect(getStoreAreaSizeClassBounds("xs")).toEqual({ max: 33.06 });
    expect(getStoreAreaSizeClassBounds("xl")).toEqual({ min: 330.58 });
  });
});

describe("labels", () => {
  it("chip text shows name, pyeong and square meters", () => {
    expect(formatStoreAreaSizeClass("s")).toBe("소형 · 10~20평 (33~66㎡)");
    expect(formatStoreAreaSizeClass("xs")).toBe("초소형 · 10평 미만 (33㎡ 미만)");
    expect(formatStoreAreaSizeClass("xl")).toBe("초대형 · 100평 이상 (331㎡ 이상)");
  });
  it("card text rounds pyeong to an integer and keeps one decimal of square meters", () => {
    expect(formatStoreArea(59.5)).toBe("규모 18평 (59.5㎡)");
    expect(formatStoreArea(undefined)).toBeUndefined();
  });
});

describe("legacy values and multi-select", () => {
  it("old map filter values convert to the new classes", () => {
    expect(legacyStoreAreaRangeToClasses("lte10")).toEqual(["xs"]);
    expect(legacyStoreAreaRangeToClasses("lte20")).toEqual(["xs", "s"]);
    expect(legacyStoreAreaRangeToClasses("lte30")).toEqual(["xs", "s", "m"]);
    expect(legacyStoreAreaRangeToClasses("gte30")).toEqual(["ml", "l", "xl"]);
    expect(legacyStoreAreaRangeToClasses("10to100")).toEqual(["s", "m", "ml", "l"]);
  });
  it("parses comma lists mixing new and old values, drops unknown tokens, keeps table order", () => {
    expect(parseStoreAreaClassList("m,s")).toEqual(["s", "m"]);
    expect(parseStoreAreaClassList("lte10, ml ,nope")).toEqual(["xs", "ml"]);
    expect(parseStoreAreaClassList(undefined)).toEqual([]);
  });
  it("several selected classes combine as a union; none selected means no filter; unknown area is filtered out when a class is chosen", () => {
    expect(isStoreAreaInClasses(40, ["s", "m"])).toBe(true);
    expect(isStoreAreaInClasses(120, ["s", "m"])).toBe(false);
    expect(isStoreAreaInClasses(80, ["m", "ml"])).toBe(true);
    expect(isStoreAreaInClasses(undefined, [])).toBe(true);
    expect(isStoreAreaInClasses(undefined, ["s"])).toBe(false);
  });
});
