import { expect, it } from "vitest";
import { countDongCustomers } from "@/domains/lead/dong-customers";

const sample = { id: "one", company_id: "alpha", address: "가상광역시 합성구", administrative_dong: "시험동", duplicate_of: null };

it("같은 동 이름이라도 회사와 지역이 다른 거래처는 제외한다", () => {
  expect(countDongCustomers([sample, { ...sample, id: "other", company_id: "beta" },
    { ...sample, id: "away", address: "가상광역시 별도구" }], "alpha", "가상 합성구")).toEqual([["시험동", 1]]);
});

it("중복 연결과 반복 행은 한 번만 세고 같은 동의 다른 거래처는 유지한다", () => {
  expect(countDongCustomers([sample, sample, { ...sample, id: "copy", duplicate_of: "one" },
    { ...sample, id: "two" }], "alpha", "가상 합성구")).toEqual([["시험동", 2]]);
});

it("동 미확인은 해당 지역에만 포함하며 주소 미상은 지역에 배정하지 않는다", () => {
  const rows = [null, " ", ""].map((administrative_dong, index) => ({ ...sample, id: String(index), administrative_dong }));
  expect(countDongCustomers([...rows, { ...sample, address: null }], "alpha", "가상 합성구")).toEqual([["", 3]]);
});

it("담당 범위가 비었거나 회사가 없으면 전체로 확대하지 않는다", () => {
  expect(countDongCustomers([sample], "alpha", "가상 합성구", new Set())).toEqual([]);
  expect(countDongCustomers([sample], "", "가상 합성구")).toEqual([]);
  expect(countDongCustomers([sample], "alpha", "가상 합성구", new Set(["one"]))).toEqual([["시험동", 1]]);
});
