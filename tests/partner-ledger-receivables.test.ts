import { expect, it, vi } from "vitest";
import { summarizeReceivables, receivablesEnabled } from "../lib/partner-ledger-receivables";

import { NextRequest } from "next/server";
import { GET } from "../app/api/partner-ledger/route";

const mocks = vi.hoisted(() => ({ pages: vi.fn(), allowed: vi.fn() }));
vi.mock("../lib/business-documents", () => ({ partnerLedgerPages: mocks.pages }));
vi.mock("../lib/auth", () => ({
  getRequestAuthScope: async () => ({ ok: true, companyId: "one" }),
  scopeHasCapability: mocks.allowed,
}));
vi.mock("../lib/feature-flags", () => ({}));
vi.mock("../lib/partner-payment-allocations", () => ({}));
vi.mock("@/domains/organization/permission-gate", () => ({ gateByPermission: mocks.allowed }));

it("기초 이월, 부분 입금, 입금 취소, 완납과 선수금을 구분한다", () => {
  const sale = { id: "a", created_at: "", customer_id: "one", entry_date: "2026-11-30", entry_type: "sale", amount: 100, reverses_entry_id: null };
  const receipt = { ...sale, id: "b", entry_type: "receipt", amount: -40 };
  expect(summarizeReceivables([
    sale, receipt, { ...sale, customer_id: "two", amount: 0 },
    { ...receipt, customer_id: "three" },
    { ...receipt, id: "c", entry_date: "2026-12-01" },
    { ...sale, id: "d", entry_date: "2026-12-02", entry_type: "reversal", amount: 40, reverses_entry_id: "c" },
  ], "2026-12-01")).toEqual([{ id: "one", opening: 60, balance: 60, last: "2026-11-30" }]);
});

it("대표 회사만 명시적으로 켠다", () => {
  vi.stubEnv("FEATURE_PROFILE_REFERENCE_COMPANY_ID", "one");
  vi.stubEnv("ERP_RECEIVABLES_ENABLED", undefined);
  expect(receivablesEnabled("one")).toBe(false);
  vi.stubEnv("ERP_RECEIVABLES_ENABLED", "true");
  expect(receivablesEnabled("two")).toBe(false);
  expect(receivablesEnabled("one")).toBe(true);
  vi.unstubAllEnvs();
});

it("원장 권한과 회사 범위를 검사한 뒤 종료일까지 모든 페이지를 합산한다", async () => {
  const request = new NextRequest("http://localhost/api/partner-ledger?view=receivables&dateFrom=2026-12-01&dateTo=2026-12-30");
  vi.stubEnv("FEATURE_PROFILE_REFERENCE_COMPANY_ID", "one");
  vi.stubEnv("ERP_RECEIVABLES_ENABLED", "true");
  mocks.allowed.mockReturnValue(false);
  expect((await GET(request)).status).toBe(403);
  expect(mocks.pages).not.toHaveBeenCalled();
  mocks.allowed.mockReturnValue(true);
  mocks.pages.mockReturnValue([[{ customer_id: "a", entry_date: "2026-11-01", amount: 90 }], [{ customer_id: "a", entry_date: "2026-12-10", amount: -10 }]]);
  expect(await (await GET(request)).json()).toEqual({ rows: [{ id: "a", opening: 90, balance: 80, last: null }] });
  expect(mocks.pages).toHaveBeenCalledWith(expect.any(String), "company_id=eq.one&partner_type=eq.customer&entry_date=lte.2026-12-30");
  vi.unstubAllEnvs();
});
