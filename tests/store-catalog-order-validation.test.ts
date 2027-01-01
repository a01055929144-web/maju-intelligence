import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { reviewKey, validateOutsideSheet } from "../lib/pricing/store-catalog-order-validation";

const db = vi.hoisted(() => vi.fn());
const visible = vi.hoisted(() => vi.fn());
vi.mock("@/lib/store", () => ({ supabaseRequest: db }));
vi.mock("../lib/pricing/catalog-price-visibility-feature", () => ({ readStoreCatalogPriceVisible: visible }));

const store = { companyId: "synthetic", customerId: "fixture" };
const id = "30000000-0000-4000-8000-000000000001";
const item = { id, sales_unit: "EA", order_pricing_mode: "fixed", tax_type: "taxable" };
const line = { productId: id, quantity: 2, unitPrice: 1, taxType: "exempt", total: 2, source: "agreement" };
const check = () => validateOutsideSheet(store, "2026-12-31", [line]);

beforeEach(() => {
  vi.stubEnv("STORE_OUTSIDE_SHEET_ENABLED", "true");
  vi.stubEnv("STORE_OUTSIDE_SHEET_COMPANY_IDS", store.companyId);
  db.mockReset();
  visible.mockReset().mockResolvedValue(true);
});

it("회사·매장·배송일·판매단위에 맞는 약속가만 선택하고 요청 금액은 버린다", async () => {
  db.mockResolvedValueOnce([item]).mockResolvedValueOnce([
    { product_catalog_id: id, sales_unit: "BOX", unit_price: 4 },
    { product_catalog_id: id, sales_unit: "EA", unit_price: 1200, tax_type: "taxable", price_includes_tax: true },
  ]);
  expect(await check()).toEqual({ status: "validated", total: 2400, tax: 218, lines: [{
    supplyAmount: 2182, taxAmount: 218, totalAmount: 2400,
    productId: id, quantity: 2, salesUnit: "EA", catalogPriceSource: "agreement", unitPrice: 1200,
    taxType: "taxable", priceIncludesTax: true,
  }] });
  expect(db).toHaveBeenCalledTimes(2);
  expect(db.mock.calls[1][0]).toContain("customer_id=eq.fixture");
  expect(db.mock.calls[1][0]).toContain("effective_from=lte.2026-12-31");
});

it.each(["catalog","base"])("약속가가 없으면 서버 %s 출처와 세금을 사용한다", async source => {
  db.mockResolvedValueOnce([item]).mockResolvedValueOnce([]).mockResolvedValueOnce([
    { price: 120, source, tax_type: "exempt", includes_tax: false },
  ]);
  expect(await check()).toMatchObject({ status: "validated", lines: [{ unitPrice: 120, catalogPriceSource: source, taxType: "exempt" }] });
  expect(JSON.parse(db.mock.calls[2][1].body)).toEqual({
    p_company: store.companyId, p_customer: store.customerId, p_product: id, p_date: "2026-12-31", p_include_promise: true,
  });
});

it("비공개·다른 회사·시가·RPC 미설치를 분리한다", async () => {
  visible.mockResolvedValueOnce(false);
  expect((await check()).status).toBe("inquiry");
  expect(db).not.toHaveBeenCalled();
  db.mockResolvedValueOnce([]).mockResolvedValueOnce([{ ...item, order_pricing_mode: "market" }]);
  expect((await check()).status).toBe("inquiry");
  expect((await check()).status).toBe("market");
  db.mockResolvedValueOnce([item]).mockResolvedValueOnce([]).mockRejectedValueOnce(Error("PGRST202"));
  expect((await check()).status).toBe("off");
});

it.each([0, null, -1])("단가 %s는 가격 문의로 보류한다", async price => {
  db.mockResolvedValueOnce([item]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ price, source: "base", tax_type: "taxable" }]);
  expect((await check()).status).toBe("inquiry");
});

it("기존 단가표 가격은 밖 품목 출처로 저장하지 않는다", async () => {
  db.mockResolvedValueOnce([item]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ price: 90, source: "promise", tax_type: "taxable" }]);
  expect((await check()).status).toBe("reconfirm");
});

afterEach(() => { vi.unstubAllEnvs(); });

it("기본 OFF와 허용 목록 밖에서는 가격 조회도 하지 않는다", async () => {
  vi.stubEnv("STORE_OUTSIDE_SHEET_ENABLED", undefined);
  expect((await check()).status).toBe("off");
  vi.stubEnv("STORE_OUTSIDE_SHEET_ENABLED", "true");
  vi.stubEnv("STORE_OUTSIDE_SHEET_COMPANY_IDS", "other");
  expect((await check()).status).toBe("off");
  expect(visible).not.toHaveBeenCalled();
  expect(db).not.toHaveBeenCalled();
});

it("중복·잘못된 수량·유효하지 않은 배송일은 조회 전에 차단한다", async () => {
  for (const quantity of [0, -1, NaN, 0.0001, 100001]) {
    expect((await validateOutsideSheet(store, "2026-12-31", [{ ...line, quantity }])).status).toBe("invalid");
  }
  expect((await validateOutsideSheet(store, "2026-12-31", [line, line])).status).toBe("invalid");
  expect((await validateOutsideSheet(store, "2026-02-30", [line])).status).toBe("invalid");
  expect(db).not.toHaveBeenCalled();
});


it("합성 견적의 단가·세금·출처·매장 변경 시 재확인 키가 달라진다", async () => {
  vi.stubEnv("STORE_LINK_SECRET", "synthetic-only-review-fixture-20261231");
  db.mockResolvedValueOnce([item]).mockResolvedValueOnce([]).mockResolvedValueOnce([
    { price: 55, source: "catalog", tax_type: "taxable", includes_tax: false },
  ]);
  const review = await check();
  if (review.status !== "validated") throw Error("fixture");
  expect(review.total).toBe(121);
  expect(review.tax).toBe(11);
  const key = reviewKey(store, "2026-12-31", "fixture", review);
  expect(key).toBeTruthy();
  expect(reviewKey({ ...store, customerId: "other" }, "2026-12-31", "fixture", review)).not.toBe(key);
  for (const change of [{ unitPrice: 56 }, { taxType: "exempt" }, { catalogPriceSource: "base" }]) {
    const lines = [{ ...review.lines[0], ...change }];
    expect(reviewKey(store, "2026-12-31", "fixture", { ...review, lines })).not.toBe(key);
  }
});
