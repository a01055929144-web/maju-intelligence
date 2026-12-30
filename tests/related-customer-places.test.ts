import { expect, it } from "vitest";
import { relatedCustomerPlaces } from "@/domains/customer/related-customer-places";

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

it("번호 누락·불완전·반복값과 다른 회사의 미조회 대상은 연결하지 않는다", () => {
  for (const businessNumber of ["", "12", "0".repeat(10)]) {
    expect(relatedCustomerPlaces({ ...current, businessNumber }, [{ ...current, id: "b", businessNumber, address: "합성" }])).toEqual([]);
  }
  expect(relatedCustomerPlaces(current, [])).toEqual([]);
});
