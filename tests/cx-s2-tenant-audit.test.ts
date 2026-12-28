import { expect, it } from "vitest";
import { chooseScope } from "../lib/auth-site";
import { companySalesLinkCode, companySalesLinkId } from "../domains/pricing/company-sales-link";

it("CX-S2 공개 영업 코드는 회사 선택에만 쓰이고 고객 세션을 관리자 권한으로 바꾸지 않는다", () => {
  const own = "a".repeat(32);
  const other = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const requestedCompanyId = companySalesLinkId(companySalesLinkCode(other))!;
  expect(requestedCompanyId).toBe(other);
  for (const site of ["admin", "company", null] as const) {
    expect(chooseScope({ site, hasAdmin: false, hasCustomer: true, customerCompanyId: own, requestedCompanyId })).toBe("customer");
    expect(chooseScope({ site, hasAdmin: false, hasCustomer: false, requestedCompanyId })).toBe("none");
  }
});

import { readPublicSalesQuote } from "../lib/sales/public-quote-read";

it("CX-S2 공개 견적의 첫 조회만 토큰으로 회사를 결정하고 품목은 회사와 견적을 함께 제한한다", async () => {
  const calls: string[] = [];
  const token = "a".repeat(36);
  const result = await readPublicSalesQuote(async <T,>(path: string) => {
    calls.push(path);
    if (path.startsWith("sales_quotes?")) return [{ company_id: "owner-a", id: "quote-a" }] as T;
    return [] as T;
  }, token, async () => undefined, () => false);
  expect(calls[0]).toContain("public_token=eq." + token + "&public_enabled=eq.true&valid_until=gt.");
  expect(calls).toContain("companies?select=name&id=eq.owner-a&limit=1");
  expect(calls.find(path => path.startsWith("sales_quote_items?"))).toContain("&company_id=eq.owner-a&quote_id=eq.quote-a&");
  expect(result?.items).toEqual([]);
});

