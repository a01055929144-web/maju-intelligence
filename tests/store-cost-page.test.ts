import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ feature: vi.fn(), rollout: vi.fn(), member: vi.fn(), fixture: vi.fn() }));
// Execute the actual TSX page with isolated server dependencies; the project test runner preserves JSX.
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as jsxRuntime from "react/jsx-runtime";
import * as accessRules from "../domains/organization/store-cost-access";
const dependencies: Record<string, unknown> = {
  "react/jsx-runtime": jsxRuntime,
  "next/link": { default: () => null },
  "@/components/public-pricing-document": { PublicPricingDocument: () => null },
  "@/components/ui/state": { ErrorState: () => null },
  "next/headers": { cookies: async () => ({ get: () => undefined }) },
  "@/components/store-app-shell": { StoreAppShell: () => null },
  "@/components/store-member-views": { StoreMemberViews: () => null },
  "@/lib/store-navigation": { STORE_VIEWS: [], storeViewFrom: () => "home" },
  "next/navigation": { notFound: () => { throw new Error("404"); } },
  "@/lib/auth": { storeMemberSessionEnabled: () => false },
  "@/lib/pricing/feature": { priceSheetsEnabled: () => true },
  "@/lib/pricing/store-order-feature": { storeOrderingEnabled: () => true },
  "@/lib/pricing/catalog-price-visibility-feature": {
    catalogPriceVisibilityEnabled: () => false,
    readStoreCatalogPriceVisible: async () => true,
  },
  "@/lib/feature-flags": { isFeatureEnabled: mocks.feature, hasFeatureRollout: mocks.rollout },
  "@/lib/store/07-store-member-context": { getStoreMemberContext: mocks.member },
  "@/lib/ci-layout-fixtures": { isCiLayoutFixturesEnabled: mocks.fixture },
  "@/components/storefront-workspace": { StorefrontWorkspace: () => null },
  "@/components/public-store-test-banner": { PublicStoreTestBanner: () => null },
  "@/components/store-address-management-panel": { StoreAddressManagementPanel: () => null },
  "@/lib/partner/store-menu": { storePartnersEnabled: () => false },
  "@/lib/store/07-store-benefits": { storeAdsEnabled: () => false },
  "@/lib/store/07-store-address-management": { isStoreAddressCompanyEnabled: () => false },
  "@/lib/store/07-store-portal": { listStorePortalAccounts: async () => null },
  "@/lib/store/07-store-payment-status": { isStorePaymentStatusEnabled: () => false, readStorePaymentStatus: async () => null },
  "@/components/store-portal": { StorePortal: () => null },
  "@/components/store-relation-preview": { StoreRelationPreview: () => null },
  "@/lib/store/07-store-activity": { recordStoreActivity: async () => undefined, relationHomeEnabled: () => false },
  "@/domains/order/order-cutoff-guidance": { orderCutoffGuidance: () => ({ open: false, message: "" }) },
  "@/domains/order/store-home-order-summary": { storeHomeOrderSummary: () => null },
  "@/domains/order/store-history-period": { storeHistoryDateRange: () => null },
  "@/application/storefront/first-order-home": { readFirstOrderHome: async () => null },
  "@/domains/organization/store-cost-access": accessRules,
};
type Page = (input: { searchParams: Promise<unknown> }) => Promise<React.ReactElement>;
function load<T>(file: string, deps: Record<string, unknown>): T {
  const compiled = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  const output = {};
  new Function("require", "exports", compiled)((name: string) => {
    const key = name.replace(/^\.\.\/\.\.\//, "@/");
    if (!(key in deps)) throw new Error(`Unexpected dependency: ${name}`);
    return deps[key];
  }, output);
  return output as T;
}
const StorePage = load<{ default: Page }>("app/store/page.tsx", dependencies).default;
const companyId = "00000000-0000-4000-8000-000000000001";
const storeAccountId = "20000000-0000-4000-8000-000000000001";
async function workspace(params = { companyId, storeAccountId }) {
  const page = await StorePage({ searchParams: Promise.resolve(params) });
  const shell = React.Children.toArray(page.props.children).find(child => React.isValidElement(child) && "stores" in (child.props as object)) as React.ReactElement<{ children: React.ReactNode }>;
  const workspace = React.Children.toArray(shell.props.children).find(child => React.isValidElement(child) && "costAccess" in (child.props as object)) as React.ReactElement<{ costAccess: unknown }>;
  return workspace;
}
async function access(params = { companyId, storeAccountId }) {
  return (await workspace(params)).props.costAccess;
}
beforeEach(() => {
  vi.resetAllMocks(); mocks.fixture.mockReturnValue(false); mocks.feature.mockReturnValue(false);
  mocks.rollout.mockReturnValue(false); mocks.member.mockResolvedValue(null);
});
describe("store cost UI permission props", () => {
  it("keeps OFF without membership lookup, including forged role and fixture query", async () => {
    expect(await access({ companyId, storeAccountId, role: "owner", fixture: "store-cost-owner" } as never)).toBeNull();
    expect(mocks.member).not.toHaveBeenCalled();
  });
  it.each(["owner", "manager", "staff"])("derives %s edit visibility from verified membership", async role => {
    mocks.feature.mockReturnValue(true); mocks.member.mockResolvedValue({ role });
    expect(await access({ companyId, storeAccountId, role: "owner" } as never)).toEqual({ companyId, storeAccountId, canManage: role !== "staff" });
    expect(mocks.member).toHaveBeenCalledExactlyOnceWith({ companyId, storeAccountId });
  });
  it("remounts private state when the selected store changes", async () => {
    mocks.feature.mockReturnValue(true); mocks.member.mockResolvedValue({ role: "owner" });
    const first = await workspace();
    const second = await workspace({ companyId, storeAccountId: "20000000-0000-4000-8000-000000000002" });
    expect(first.key).not.toBe(second.key);
  });
  it("fails closed with guidance on missing membership or failed lookup", async () => {
    mocks.feature.mockReturnValue(true);
    expect(await access()).toEqual({ message: expect.stringContaining("로그인") });
    mocks.member.mockRejectedValueOnce(new Error("unavailable"));
    expect(await access()).toEqual({ message: expect.stringContaining("다시 시도") });
  });
});

// 같은 서버 페이지 실행기에 합성 홈 의존성만 주입한다. 실제 첫 주문 판정을 거친다.
describe("매장 홈 서버 조회", () => {
  const orders = vi.fn(), address = vi.fn(), storefront = vi.fn();
  const account = { companyId, storeAccountId, customerName: "합성 매장", documents: [
    { href: "/store#synthetic", canOrder: true, kind: "sheet", title: "합성 문서", validUntil: "2099-12-31" },
  ], catalogHref: "/store#fallback" };
  const deps = { ...dependencies,
    "@/lib/store/07-store-portal": { listStorePortalAccounts: async () => [account], listStorePortalOrders: orders },
    "@/lib/store/07-store-address-management": { getStoreAddress: address, isStoreAddressCompanyEnabled: () => false },
    "@/lib/pricing/storefront": { readStorefront: storefront },
    "@/lib/pricing/catalog-price-visibility-feature": { catalogPriceVisibilityEnabled: () => false, readStoreCatalogPriceVisible: async () => false },
    "next/navigation": { redirect: () => { throw new Error("redirect"); } },
  };
  Object.assign(deps, { "@/domains/order/first-order-rules": load("domains/order/first-order-rules.ts", deps) });
  Object.assign(deps, { "@/application/storefront/first-order-home": load("application/storefront/first-order-home.ts", deps) });
  const render = load<{ default: Page }>("app/store/page.tsx", deps).default;
  const home = () => render({ searchParams: Promise.resolve({}) });
  async function memberProps(page: ReturnType<Page>) {
    const shell = React.Children.toArray((await page).props.children).find(node => React.isValidElement(node) && "stores" in (node.props as object)) as React.ReactElement;
    const workspace = React.Children.toArray(shell.props.children).find(node => React.isValidElement(node) && "memberView" in (node.props as object)) as React.ReactElement;
    return workspace.props.memberView.props;
  }

  beforeEach(() => {
    mocks.feature.mockImplementation((key: string) => ["STORE_ORDER_HISTORY", "FIRST_ORDER_V2"].includes(key));
    orders.mockResolvedValue([]);
    address.mockResolvedValue({ address: "합성" });
    storefront.mockResolvedValue({ canOrder: false });
  });
  it("첫 주문 전에는 주문 조회 대기 중에 마감을 읽고 같은 링크와 빈 내역을 한 번만 읽는다", async () => {
    let finish!: () => void;
    const gate = new Promise<void>(resolve => { finish = resolve; });
    orders.mockImplementationOnce(async () => { await gate; return []; });
    const page = home();
    try {
      await vi.waitFor(() => expect(storefront).toHaveBeenCalledWith("synthetic"));
      expect(orders).toHaveBeenCalledTimes(1);
    } finally { finish(); }
    const member = await memberProps(page);
    expect(member.home.props.children[0].props.children.props.firstOrder.stage).toBe("order");
    expect(storefront).toHaveBeenCalledTimes(1);
    expect(orders).toHaveBeenCalledTimes(1);
    expect(address).toHaveBeenCalledTimes(1);
  });
  it("마감 조회가 실패해도 첫 주문과 내역은 유지하고 요청을 반복하지 않는다", async () => {
    storefront.mockRejectedValueOnce(new Error("synthetic"));
    const member = await memberProps(home());
    expect(member.orders).toEqual([]);
    expect(member.historyError).toBe(false);
    expect(member.home.props.children[0].props.children.props.firstOrder.stage).toBe("order");
    expect(storefront).toHaveBeenCalledTimes(1);
  });
  it("재주문은 주소를 읽지 않고 비공개 금액을 계속 가린다", async () => {
    orders.mockResolvedValue([{ known_total: 100, lines: [{ unit_price: 50, total_amount: 100 }] }]);
    const member = await memberProps(home());
    expect(member.orders).toEqual([{ known_total: null, lines: [{ unit_price: null, total_amount: null }] }]);
    expect(address).not.toHaveBeenCalled();
    expect(orders).toHaveBeenCalledTimes(1);
  });
  it("받은 단가표 자동 이동 설정이 있어도 홈에서 주문과 마감을 조회한다", async () => {
    mocks.feature.mockImplementation((key: string) => ["STORE_RECEIVED_ORDER_HOME", "STORE_ORDER_HISTORY"].includes(key));
    const member = await memberProps(home());
    expect(member.account.catalogHref).toBe("/store#fallback");
    expect(member.homeOrder.href).toBe("/store?view=order#synthetic");
    expect(orders).toHaveBeenCalledTimes(1);
    expect(storefront).toHaveBeenCalledTimes(1);
    expect(storefront).toHaveBeenCalledWith("synthetic");
  });
});
