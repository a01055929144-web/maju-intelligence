import { expect, test } from "vitest";
import { regionBoard } from "../application/admin/region-board";

const names = new Map([["a", "합성 유통"], ["b", "시험 상사"], ["c", "합성 광고"]]);
test("같은 고객사의 중복을 빼고 시도까지 일치하는 지역만 강조한다", () => {
  const { companies } = regionBoard([
    { company_id: "a", label: "서울 중구" }, { company_id: "a", label: "서울특별시 중구" },
    { company_id: "b", label: " 서울특별시   중구 " }, { company_id: "b", label: "부산광역시 중구" },
  ], [], names);
  expect(companies.map(row => row.count)).toEqual([2, 2, 1]);
  expect(companies[2].province).toBe("부산광역시");
});

test("배정만 있는 시군구의 빈자리와 제휴만 있는 시군구를 함께 표시한다", () => {
  const { slots, advertising } = regionBoard([{ company_id: "a", label: "충북 청주시" }], [
    { company_id: "a", category: "general", region: "서울특별시 강남구" },
    { company_id: "b", category: "general", region: "경기도 평택시" },
    { company_id: "c", category: "ads", region: "*" },
  ], names);
  expect(slots).toHaveLength(3);
  expect(slots.find(row => row.area === "서울특별시 강남구")?.occupants.general).toBe("합성 유통");
  expect(slots.find(row => row.area === "경기도 평택시")?.occupants.general).toBe("시험 상사");
  expect(slots.find(row => row.area === "충청북도 청주시")?.occupants.general).toBe("");
  expect(advertising).toBe("합성 광고");
});

test("배정 없는 빈 목록과 지역 미확인을 구분한다", () => {
  expect(regionBoard([], [], names)).toEqual({ companies: [], slots: [], advertising: "" });
  const result = regionBoard([{ company_id: "a", label: "" }], [], names);
  expect(result.companies[0].area).toBe("지역 미확인");
  expect(result.slots).toEqual([]);
});

test("상세로 좁혀도 전체 고객사 겹침 수와 분야별 참여사를 유지하고 광고는 시군구를 채우지 않는다", () => {
  const rows = [
    { company_id: "a", label: "서울특별시 강남구" }, { company_id: "b", label: "서울 강남구" },
    { company_id: "a", label: "서울특별시 송파구" }, { company_id: "b", label: "서울특별시 마포구" },
  ];
  const board = regionBoard(rows, [
    { company_id: "b", region: "서울특별시 강남구", category: "general" },
    { company_id: "c", region: "*", category: "ads" },
  ], names, "a");
  expect(board.companies.map(row => row.count)).toEqual([2, 1]);
  expect(board.companies.map(row => row.slot?.vacant)).toEqual([false, true]);
  expect(board.slots).toHaveLength(2);
  expect(board.slots[0].occupants.general).toBe(names.get("b"));
});
