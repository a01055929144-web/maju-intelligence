import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "../app/api/store/period-statement/route";

const stubs = vi.hoisted(() => ({ member: vi.fn(), stores: vi.fn(), visible: vi.fn(), read: vi.fn(), enabled: vi.fn() }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: () => true }));
vi.mock("@/lib/store/07-store-member-context", () => ({ getStoreMemberContext: stubs.member }));
vi.mock("@/lib/store", () => ({ supabaseRequest: stubs.stores }));
vi.mock("@/lib/pricing/catalog-price-visibility-feature", () => ({ readStoreCatalogPriceVisible: stubs.visible }));
vi.mock("@/lib/partner-ledger-period-statements", () => ({ readPeriodStatements: stubs.read, periodStatementsEnabled: stubs.enabled }));

const companyId = "00000000-0000-4000-8000-000000000001";
const storeAccountId = "00000000-0000-4000-8000-000000000002";
const customer = "00000000-0000-4000-8000-000000000003";
const request = (from = "2026-12-01") => GET(new NextRequest("http://localhost/api/store/period-statement?" +
  new URLSearchParams({ companyId, storeAccountId, customerId: "forged", from, to: "2026-12-30" })));

beforeEach(() => {
  vi.resetAllMocks();
  stubs.enabled.mockReturnValue(true);
  stubs.member.mockResolvedValue({ role: "owner" });
  stubs.stores.mockResolvedValue([{ customer_id: customer }]);
  stubs.visible.mockResolvedValue(true);
});

it("회사·매장 연결로만 매출처를 확정하고 전표일 기준 매출·반품을 내려준다", async () => {
  const line = { product_name_snapshot: '=합성,"품목"', quantity: 1, unit_snapshot: "망",
    unit_price: 1100, supply_amount: 1000, tax_amount: 100, total_amount: 1100 };
  stubs.read.mockResolvedValue(["sale", "sale_return"].map(document_type => ({
    document_type, document_date: "2026-12-01", document_number: "합성", partner_name_snapshot: "PRIVATE", lines: [line],
  })));
  const response = await request();
  expect(stubs.member).toHaveBeenCalledWith({ companyId, storeAccountId });
  expect(stubs.stores.mock.calls[0][0]).toContain("company_id=eq." + companyId + "&id=eq." + storeAccountId);
  expect(stubs.visible).toHaveBeenCalledWith(companyId, customer);
  expect(stubs.read).toHaveBeenCalledWith(companyId, customer, "2026-12-01", "2026-12-30");
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("content-disposition")).toContain("statement-2026-12-01-2026-12-30.csv");
  const csv = await response.text();
  expect(csv).toContain('"매출","\'=합성,""품목"""');
  expect(csv).toContain('"반품"');
  expect(csv).not.toMatch(/PRIVATE|forged/);
});

it("꺼짐·비회원·직원·연결 없음·가격 비공개 시 명세서 조회 전 거절", async () => {
  stubs.enabled.mockReturnValueOnce(false);
  expect((await request()).status).toBe(404);
  expect(stubs.member).not.toHaveBeenCalled();
  stubs.member.mockResolvedValueOnce(null).mockResolvedValueOnce({ role: "staff" });
  for (let i = 0; i < 2; i++) expect((await request()).status).toBe(404);
  expect(stubs.stores).not.toHaveBeenCalled();
  stubs.stores.mockResolvedValueOnce([]);
  expect((await request()).status).toBe(404);
  stubs.visible.mockResolvedValueOnce(false);
  expect((await request()).status).toBe(404);
  expect(stubs.read).not.toHaveBeenCalled();
});

it("기간 오류와 빈 결과·전표 불일치에서 파일을 만들지 않는다", async () => {
  for (const from of ["2026-02-30", "2027-01-01", "2024-01-01"]) expect((await request(from)).status).toBe(400);
  expect(stubs.member).not.toHaveBeenCalled();
  stubs.read.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("PRIVATE"));
  expect((await request()).status).toBe(404);
  const failure = await request();
  expect(failure.status).toBe(500);
  expect(await failure.text()).not.toContain("PRIVATE");
});

it("기능을 허용한 매장의 유효한 선택 기간만 다운로드에 전달한다", async () => {
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { StoreMemberHistoryV2 } = await import("../components/store-member-history-v2");
  const render = (allowStatementDownload: boolean, initialFrom: string) => renderToStaticMarkup(createElement(StoreMemberHistoryV2, {
    companyId, storeAccountId, orders: [], today: "2026-12-30", initialPeriod: "custom", initialFrom,
    initialTo: "2026-12-16", allowStatementDownload, deliveryPhotosEnabled: false,
  }));
  expect(render(false, "2026-12-10")).not.toContain("/api/store/period-statement");
  expect(render(true, "2026-12-17")).not.toContain("/api/store/period-statement");
  expect(render(true, "2026-12-10")).toContain(
    `/api/store/period-statement?companyId=${companyId}&amp;storeAccountId=${storeAccountId}&amp;from=2026-12-10&amp;to=2026-12-16`,
  );
});
