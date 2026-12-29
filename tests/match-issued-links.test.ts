import { expect, it } from "vitest";
import { matchIssuedLinks } from "@/domains/pricing/match-issued-links";

const customers = [{ id: "a", customer_name: "합성 하나" }, { id: "b", customer_name: "합성 둘" }];
const first = { customerId: "a", url: "/synthetic/one", created: false };
const second = { customerId: "b", url: "/synthetic/two", created: true };

it("발급 응답 순서와 무관하게 선택한 매장별로 기존 링크와 새 링크를 구분한다", () => {
  expect(matchIssuedLinks(["a", "b"], customers, [second, first])).toEqual([
    { ...first, name: "합성 하나" }, { ...second, name: "합성 둘" },
  ]);
});

it("중복 선택 또는 중복 응답이면 링크를 표시하지 않는다", () => {
  expect(matchIssuedLinks(["a", "a"], customers, [first, first])).toEqual(null);
  expect(matchIssuedLinks(["a", "b"], customers, [first, first])).toEqual(null);
});

it("선택 외 거래처, 누락된 매장과 빈 주소는 복사 대상에서 제외한다", () => {
  expect(matchIssuedLinks(["a", "b"], customers, [first, { ...second, customerId: "other" }])).toEqual(null);
  expect(matchIssuedLinks(["a", "b"], customers, [first])).toEqual(null);
  expect(matchIssuedLinks(["a", "b"], customers, [first, { ...second, url: "" }])).toEqual(null);
  expect(matchIssuedLinks(["a", "b"], customers.slice(0, 1), [first, second])).toEqual(null);
});
