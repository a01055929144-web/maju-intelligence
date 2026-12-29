import { expect, it } from "vitest";
import { getCustomerNavigationGroups } from "../lib/customer-navigation";

// 12/28: 연락 전 매장 문의가 있으면 [리드] 메뉴에 배지.
it("연락 전 문의 수를 리드 메뉴 배지로 보인다", () => {
  const lead = (count?: number) => getCustomerNavigationGroups(false, "owner", true, true, 0, false, undefined, count)
    .flatMap(group => group.items).find(item => item.href === "/leads");
  expect(lead(2)?.badge).toBe("문의 2");
  expect(lead(0)?.badge).toBeUndefined();
  expect(lead()?.badge).toBeUndefined();
});
