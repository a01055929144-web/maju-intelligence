import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/store", () => ({}));
vi.mock("@/lib/gov-restaurant", () => ({}));
import { backfillProgress, nextBackfillTask } from "../lib/gov-area-backfill";

// 합성 지역 코드만.
describe("영업 지역 첫 채우기 순서", () => {
  it("데이터셋·지역 순서로 끝나지 않은 첫 작업을 고른다", () => {
    expect(nextBackfillTask(["1111111", "2222222"], {})).toEqual({ key: "general_restaurants:1111111", dataset: "general_restaurants", code: "1111111", page: 1 });
    const cursors = { "general_restaurants:1111111": { page: 9, totalPages: 8, done: true, rows: 800, timeouts: 0 },
      "general_restaurants:2222222": { page: 3, totalPages: 5, done: false, rows: 200, timeouts: 0 } };
    expect(nextBackfillTask(["1111111", "2222222"], cursors)?.key).toBe("general_restaurants:2222222");
    expect(nextBackfillTask(["1111111", "2222222"], cursors)?.page).toBe(3);
  });

  it("모두 끝나면 null, 진행률은 받은 페이지·전체 페이지·행 수", () => {
    const done = { page: 2, totalPages: 1, done: true, rows: 10, timeouts: 0 };
    const all = { "general_restaurants:1111111": done, "rest_cafes:1111111": done };
    expect(nextBackfillTask(["1111111"], all)).toBeNull();
    expect(backfillProgress(["1111111"], all)).toEqual({ done: 2, total: 2, pages: 2, totalPages: 2, rows: 20 });
  });
});

describe("trimAddressForGeocode", () => {
  it("호수·건물명·괄호를 떼고 도로명+번호만", async () => {
    const { trimAddressForGeocode } = await import("../lib/gov-area-backfill");
    expect(trimAddressForGeocode("경기도 합성시 합성면 합성대로 2651, 203,204호 (외1필지 합성)")).toBe("경기도 합성시 합성면 합성대로 2651");
    expect(trimAddressForGeocode("경기도 합성시 합성로 4-1 (합성동)")).toBe("경기도 합성시 합성로 4-1");
    expect(trimAddressForGeocode("경기도 합성시 합성로 4-1")).toBe("경기도 합성시 합성로 4-1");
  });
});
