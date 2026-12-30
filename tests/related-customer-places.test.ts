import { expect, it } from "vitest";
import { readRelatedPlaces, relatedCustomerPlaces } from "@/domains/customer/related-customer-places";

const current = { id: "a", customerName: "합성 홀", address: "가상 1층", businessNumber: "12345" + "67890", subBusinessNumber: "0001" };

it("같은 번호의 다른 종사업장·층·주방만 한 번씩 표시한다", () => {
  const kitchen = { ...current, id: "k", customerName: "합성 주방" };
  const others = relatedCustomerPlaces(current, [
    current, { ...current, id: "same", customerName: "합성-홀", address: "가상1층" },
    { ...current, id: "branch", subBusinessNumber: "0002" },
    { ...current, id: "floor", address: "가상 2층", businessNumber: ["123", "45", "67890"].join("-") },
    kitchen, kitchen, { ...kitchen, id: "other", businessNumber: "98765" + "43210" },
  ]);
  expect(others.map(item => item.id)).toEqual(["branch", "floor", "k"]);
});

it("번호 누락·불완전·반복값과 빈 조회 목록은 연결하지 않는다", () => {
  for (const businessNumber of ["", "12", "0".repeat(10)]) {
    expect(relatedCustomerPlaces({ ...current, businessNumber }, [{ ...current, id: "b", businessNumber, address: "합성" }])).toEqual([]);
  }
  expect(relatedCustomerPlaces(current, [])).toEqual([]);
});

it("담당 필터로 첫 페이지가 비어도 원장 조회 한도만큼 건너뛰고 다음 페이지에서 찾는다", async () => {
  const offsets: number[] = [];
  const other = { ...current, id: "branch", subBusinessNumber: "0002" };
  const result = await readRelatedPlaces(current, 3, async offset => {
    offsets.push(offset);
    return { customers: offset ? [other, other] : [], truncated: offset === 0 };
  });
  expect(offsets).toEqual([0, 3]);
  expect(result).toEqual([other]);
});
