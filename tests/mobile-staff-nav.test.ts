import { describe, expect, it } from "vitest";
import { staffNavItems } from "../lib/mobile/staff-nav";

describe("기사·영업 공용 아래 메뉴", () => {
  it("영업 권한이 있으면 오늘 코스·영업·영업 지도·배송 기록 순서", () => {
    expect(staffNavItems(true).map((item) => item.label)).toEqual(["오늘 코스", "영업", "영업 지도", "배송 기록"]);
  });
  it("배송만 하는 기사는 영업 칸이 빠진다", () => {
    expect(staffNavItems(false).map((item) => item.label)).toEqual(["오늘 코스", "배송 기록"]);
  });
  it("돌아오는 더보기(/mobile) 칸이 없다", () => {
    expect(staffNavItems(true).some((item) => item.href === "/mobile")).toBe(false);
  });
});
