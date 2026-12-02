import { describe, expect, it } from "vitest";
import {
  formatStoreArea, formatStoreAreaFilterLabel, legacyStoreAreaRangeToFilter, matchesStoreAreaFilter, parseStoreAreaFilterParams,
  pyeongToFilterSqm, sliderStopToSqm, sqmToSliderStop
} from "../domains/lead/store-area";

describe("matchesStoreAreaFilter — 최소·최대 모두 포함, 미확인은 범위를 고르면 빠짐", () => {
  const filter = { minSqm: pyeongToFilterSqm(10), maxSqm: pyeongToFilterSqm(30) }; // 33.06 ~ 99.17㎡
  it("boundary values are inside; just outside is out", () => {
    expect(pyeongToFilterSqm(10)).toBe(33.06);
    expect(pyeongToFilterSqm(20)).toBe(66.12);
    expect(pyeongToFilterSqm(30)).toBe(99.17);
    expect(pyeongToFilterSqm(40)).toBe(132.23);
    expect(matchesStoreAreaFilter(33.05, filter)).toBe(false);
    expect(matchesStoreAreaFilter(33.06, filter)).toBe(true);
    expect(matchesStoreAreaFilter(66.12, filter)).toBe(true);
    expect(matchesStoreAreaFilter(99.17, filter)).toBe(true);
    expect(matchesStoreAreaFilter(99.18, filter)).toBe(false);
  });
  it("open-ended ranges", () => {
    expect(matchesStoreAreaFilter(500, { minSqm: 66.12 })).toBe(true);
    expect(matchesStoreAreaFilter(60, { minSqm: 66.12 })).toBe(false);
    expect(matchesStoreAreaFilter(10, { maxSqm: 33.06 })).toBe(true);
    expect(matchesStoreAreaFilter(40, { maxSqm: 33.06 })).toBe(false);
  });
  it("no range shows everything including unknown areas; a range drops unknown areas", () => {
    for (const value of [undefined, null, 0, -1, 200_000]) {
      expect(matchesStoreAreaFilter(value as number | null | undefined, undefined)).toBe(true);
      expect(matchesStoreAreaFilter(value as number | null | undefined, {})).toBe(true);
      expect(matchesStoreAreaFilter(value as number | null | undefined, { minSqm: 1 })).toBe(false);
    }
  });
});

describe("old saved filters and API params", () => {
  it("legacy values convert to the same ranges", () => {
    expect(legacyStoreAreaRangeToFilter("lte10")).toEqual({ maxSqm: 33.06 });
    expect(legacyStoreAreaRangeToFilter("lte20")).toEqual({ maxSqm: 66.12 });
    expect(legacyStoreAreaRangeToFilter("lte30")).toEqual({ maxSqm: 99.17 });
    expect(legacyStoreAreaRangeToFilter("gte30")).toEqual({ minSqm: 99.17 });
    expect(legacyStoreAreaRangeToFilter("10to100")).toEqual({ minSqm: 33.06, maxSqm: 330.58 });
  });
  it("API params: new min/max win over the legacy value, bad numbers are dropped, swapped bounds are fixed", () => {
    expect(parseStoreAreaFilterParams("66.12", null)).toEqual({ minSqm: 66.12 });
    expect(parseStoreAreaFilterParams(null, "99.17", "lte10")).toEqual({ maxSqm: 99.17 });
    expect(parseStoreAreaFilterParams(null, null, "lte20")).toEqual({ maxSqm: 66.12 });
    expect(parseStoreAreaFilterParams("abc", "-3", null)).toBeUndefined();
    expect(parseStoreAreaFilterParams("99", "33", null)).toEqual({ minSqm: 33, maxSqm: 99 });
    expect(parseStoreAreaFilterParams(null, null, "nope")).toBeUndefined();
  });
});

describe("labels", () => {
  it("range text in pyeong and square meters", () => {
    expect(formatStoreAreaFilterLabel(undefined, "pyeong")).toBe("면적");
    expect(formatStoreAreaFilterLabel({ minSqm: 66.12 }, "pyeong")).toBe("20평~");
    expect(formatStoreAreaFilterLabel({ maxSqm: 99.17 }, "pyeong")).toBe("~30평");
    expect(formatStoreAreaFilterLabel({ minSqm: 33.06, maxSqm: 99.17 }, "pyeong")).toBe("10~30평");
    expect(formatStoreAreaFilterLabel({ minSqm: 66.12 }, "sqm")).toBe("66.1㎡~");
    expect(formatStoreAreaFilterLabel({ minSqm: 33.06, maxSqm: 99.17 }, "sqm")).toBe("33.1~99.2㎡");
  });
  it("card text is one unit only", () => {
    expect(formatStoreArea(59.5)).toBe("18평");
    expect(formatStoreArea(59.5, "sqm")).toBe("60㎡");
    expect(formatStoreArea(undefined)).toBeUndefined();
  });
});

describe("slider stops", () => {
  it("ticks map to boundary square meters and back; ends are open", () => {
    expect([0, 1, 2, 3, 4, 5].map(sliderStopToSqm)).toEqual([undefined, 33.06, 66.12, 99.17, 132.23, undefined]);
    expect(sqmToSliderStop(undefined, "min")).toBe(0);
    expect(sqmToSliderStop(undefined, "max")).toBe(5);
    expect(sqmToSliderStop(66.12, "min")).toBe(2);
    expect(sqmToSliderStop(52, "max")).toBe(2); // 약 15.7평 → 가장 가까운 눈금 20평
  });
});
