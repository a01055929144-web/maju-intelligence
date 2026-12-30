import { previewStocktake } from "../domains/inventory/stocktake-import";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { supabaseRequest } = vi.hoisted(() => ({ supabaseRequest: vi.fn() }));
vi.mock("../lib/store", () => ({ supabaseRequest }));

import { listOrderStockLevels, inventoryLedger, inventoryCatalog, setInventoryTracking, createAndPostStocktake, listInventory, listInventoryIssues, listInventoryMovements, listUnitConversions, searchStocktakeProducts } from "../lib/inventory";

describe("inventory data access", () => {
  beforeEach(() => supabaseRequest.mockReset());

  it("pages balances from inventory_balances instead of loading the full catalog", async () => {
    supabaseRequest.mockResolvedValueOnce([]);
    await listInventory("company-1", { search: "두부", filter: "negative" });
    const path = supabaseRequest.mock.calls[0][0] as string;
    expect(path).toContain("inventory_balances?");
    expect(path).toContain("limit=101");
    expect(path).toContain("on_hand_quantity=lt.0");
    expect(path).toContain("product_catalog.or=");
    expect(path).toContain("category.ilike.*" + encodeURIComponent("두부") + "*");
    expect(path).not.toContain("limit=5000");
  });

  it("lists only positive balances under the in-stock filter", async () => {
    const balances = [
      { product_catalog_id: "negative", on_hand_quantity: -3 },
      { product_catalog_id: "zero", on_hand_quantity: 0 },
      { product_catalog_id: "positive", on_hand_quantity: 17 },
    ];
    supabaseRequest.mockImplementationOnce(async (path: string) => {
      const quantityFilter = new URLSearchParams(path.split("?")[1]).get("on_hand_quantity");
      if (quantityFilter === "gt.0") return balances.filter((row) => row.on_hand_quantity > 0);
      if (quantityFilter === "neq.0") return balances.filter((row) => row.on_hand_quantity !== 0);
      throw new Error(`Unexpected stock filter: ${quantityFilter}`);
    }).mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const result = await listInventory("company-1", { filter: "in_stock" });
    expect(result.items.map(({ id, onHand }) => [id, onHand])).toEqual([["positive", 17]]);
  });

  it("preserves source document IDs only from company-scoped movements", async () => {
    supabaseRequest.mockResolvedValueOnce([
      { id: "sale-move", movement_type: "sale_out", source_document_id: "sale-id", business_documents: { partner_name_snapshot: "합성 매장" } },
      { id: "purchase-move", movement_type: "purchase_in", source_document_id: "purchase-id", business_documents: null },
      { id: "stocktake-move", movement_type: "adjustment", source_document_id: null, business_documents: null },
    ]);
    const movements = await listInventoryMovements("company-1", "product-1");
    expect(movements.map(({ source_document_id }) => source_document_id)).toEqual(["sale-id", "purchase-id", null]);
    const path = supabaseRequest.mock.calls[0][0] as string;
    expect(path).toContain("source_document_id");
    expect(path).toContain("&company_id=eq.company-1&product_catalog_id=eq.product-1");
  });

  it("labels the reconciled balance with the confirmed base unit and preserves the legacy fallback", async () => {
    supabaseRequest.mockResolvedValueOnce([
      { product_catalog_id: "reconciled", on_hand_quantity: 17, product_catalog: { id: "reconciled", sales_unit: "BOX" } },
      { product_catalog_id: "legacy", on_hand_quantity: 8, product_catalog: { id: "legacy", sales_unit: "BOX" } },
    ]).mockResolvedValueOnce([]).mockResolvedValueOnce([
      { product_catalog_id: "reconciled", unit_name: "EA" },
    ]);

    const result = await listInventory("company-1");
    expect(result.items.map(({ id, onHand, baseUnit }) => ({ id, onHand, baseUnit }))).toEqual([
      { id: "reconciled", onHand: 17, baseUnit: "EA" },
      { id: "legacy", onHand: 8, baseUnit: "BOX" },
    ]);
    expect(supabaseRequest.mock.calls[2][0]).toContain(
      "company_id=eq.company-1&product_catalog_id=in.(reconciled,legacy)&is_base=eq.true&is_confirmed=eq.true",
    );
  });

  it("loads conversions only after a product is selected", async () => {
    supabaseRequest.mockResolvedValueOnce([]);
    await listUnitConversions("company-1", { search: "계란" });
    expect(supabaseRequest).toHaveBeenCalledTimes(1);
    expect(supabaseRequest.mock.calls[0][0]).toContain("limit=50");

    supabaseRequest.mockReset();
    supabaseRequest.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await listUnitConversions("company-1", { productId: "product-1" });
    expect(supabaseRequest).toHaveBeenCalledTimes(2);
    expect(supabaseRequest.mock.calls[1][0]).toContain("product_catalog_id=eq.product-1");
  });

  it("filters tracked inventory before balance pagination", async () => {
    supabaseRequest.mockResolvedValueOnce([{ product_catalog_id: "product-1", tracking_enabled: true, safety_stock_quantity: 0 }]).mockResolvedValueOnce([]);
    await listInventory("company-1", { filter: "tracked" });
    expect(supabaseRequest.mock.calls[0][0]).toContain("tracking_enabled=eq.true");
    expect(supabaseRequest.mock.calls[1][0]).toContain("product_catalog_id=in.(product-1)");
  });

  it("searches the catalog for first stocktake products and treats missing balances as zero", async () => {
    supabaseRequest.mockResolvedValueOnce([{ id: "product-1", product_code: "P-1", canonical_name: "두부", purchase_product_name: "두부", sales_unit: "모" }]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await expect(searchStocktakeProducts("company-1", "두부")).resolves.toEqual([{ id: "product-1", code: "P-1", name: "두부", baseUnit: "모", onHand: 0 }]);
    expect(supabaseRequest.mock.calls[0][0]).toContain("limit=50");
  });

  it("shows stocktake counts in the same unit as the reconciled stock balance", async () => {
    supabaseRequest.mockResolvedValueOnce([
      { id: "synthetic-item", product_code: "FIXTURE", canonical_name: "합성 상품", sales_unit: "BOX" },
    ]).mockResolvedValueOnce([
      { product_catalog_id: "synthetic-item", on_hand_quantity: 17 },
    ]).mockResolvedValueOnce([
      { product_catalog_id: "synthetic-item", unit_name: "EA" },
    ]);

    await expect(searchStocktakeProducts("company-1", "합성 상품")).resolves.toEqual([
      { id: "synthetic-item", code: "FIXTURE", name: "합성 상품", onHand: 17, baseUnit: "EA" },
    ]);
    expect(supabaseRequest.mock.calls[2][0]).toContain(
      "company_id=eq.company-1&product_catalog_id=in.(synthetic-item)&is_base=eq.true&is_confirmed=eq.true",
    );
  });

  it("limits inventory issue scanning to recent pages", async () => {
    supabaseRequest.mockResolvedValueOnce([]);
    const result = await listInventoryIssues("company-1", 2);
    expect(result).toEqual({ items: [], hasMore: false, nextPage: null });
    const path = supabaseRequest.mock.calls[0][0] as string;
    expect(path).toContain("limit=51");
    expect(path).toContain("offset=100");
    expect(path).toContain("document_date=gte.");
  });

  it("finds resolved vouchers with no movement in the inventory issues queue", async () => {
    const purchase = { id: "purchase-id", document_number: "SYN-P-01" };
    const sale = { id: "sale-id", document_number: "SYN-S-01" };
    supabaseRequest.mockImplementationOnce(async () => [purchase, sale])
      .mockResolvedValueOnce([{ resolve_status: "ok", line_count: 1 }])
      .mockResolvedValueOnce([{ resolve_status: "ok", line_count: 1 }])
      .mockImplementationOnce(async (path: string) => {
        expect(path).toContain("company_id=eq.company-1&source_document_id=eq.purchase-id");
        return [];
      })
      .mockImplementationOnce(async (path: string) => {
        expect(path).toContain("company_id=eq.company-1&source_document_id=eq.sale-id");
        return [{ id: "sale-movement" }];
      });

    await expect(listInventoryIssues("company-1")).resolves.toEqual({
      items: [{ ...purchase, resolveStatus: "pending_application", lineCount: 1 }],
      hasMore: false,
      nextPage: null,
    });
  });

  it("deletes a draft stocktake header when line insertion fails", async () => {
    supabaseRequest
      .mockResolvedValueOnce([{ id: "stocktake-1" }])
      .mockRejectedValueOnce(new Error("line failure"))
      .mockResolvedValueOnce(null);
    await expect(createAndPostStocktake("company-1", {
      countedOn: "2026-10-16",
      reason: "정기 실사",
      lines: [{ productId: "product-1", countedQuantity: 3 }],
    }, "운영자")).rejects.toThrow("line failure");
    expect(supabaseRequest).toHaveBeenLastCalledWith(
      "inventory_stocktakes?company_id=eq.company-1&id=eq.stocktake-1&status=eq.draft",
      { method: "DELETE" },
    );
  });
});


it("reads unconfigured items and changes only tracking fields in the scoped company", async () => {
  const id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  supabaseRequest.mockReset().mockResolvedValueOnce([{ id, category: "당일 사입" }, { id: "b" }])
    .mockResolvedValueOnce([{ product_catalog_id: id, tracking_enabled: false }]);
  const rows = await inventoryCatalog("company-1");
  expect(rows.map(row => row.enabled)).toEqual([false, true]);
  expect(rows[0].category).toBe("당일 사입");
  await setInventoryTracking("company-1", [id, id], true, "테스트");
  expect(JSON.parse(supabaseRequest.mock.calls[2][1].body)).toEqual([{
    company_id: "company-1", product_catalog_id: id, tracking_enabled: true,
    updated_by_name: "테스트", updated_at: expect.any(String),
  }]);
  await expect(setInventoryTracking("company-1", [], false, "테스트")).rejects.toThrow();
  expect(supabaseRequest).toHaveBeenCalledTimes(3);
});


it("returns dated order stock levels for scoped balances except same-day purchases and disabled products", async () => {
  const ids = ["negative", "zero", "threshold", "enough", "today", "disabled", "missing"];
  supabaseRequest.mockReset().mockResolvedValueOnce([-1, 0, 2, 3, 0, 0].map((quantity, index) => ({
    product_catalog_id: ids[index], on_hand_quantity: quantity, updated_at: "2026-12-30T02:00:00Z",
    product_catalog: { category: index === 4 ? "당일 사입" : "식품" },
  }))).mockResolvedValueOnce([
    { product_catalog_id: "threshold", tracking_enabled: true, safety_stock_quantity: 2 },
    { product_catalog_id: "disabled", tracking_enabled: false, safety_stock_quantity: 1 },
  ]);
  const levels = await listOrderStockLevels("company-1", ids);
  expect(Array.from(levels.values(), item => item.level)).toEqual(["sold_out", "sold_out", "low", "available"]);
  expect(levels.get("threshold")?.asOf).toBe("2026-12-30T02:00:00Z");
  for (const [path] of supabaseRequest.mock.calls) expect(path).toContain("company_id=eq.company-1");
});

it("keeps zero and decimal counts while holding only ambiguous or invalid stocktake rows", () => {
  const products = ["001", "B", "C", "D", "E", "F", "F", "G"].map(code => ({ id: code, code, name: code }));
  const preview = previewStocktake([
    ["실사 수량", "품목코드"], [0, "001"], [], ["1.125", "B"], [-1, "C"],
    [1, "D"], [2, "D"], [1, "E"], [2, "F"], [1, "unknown"], ["", "G"],
  ], products, { E: "0" });
  expect(preview.filter(row => !row.problem)).toEqual([
    expect.objectContaining({ line: 2, productId: "001", quantity: 0 }),
    expect.objectContaining({ line: 4, productId: "B", quantity: 1.125 }),
  ]);
  expect(preview.filter(row => row.problem)).toHaveLength(7);
});


it("carries prior movements into opening and counts both ledger boundaries without rounding drift", async () => {
  supabaseRequest.mockReset();
  await expect(inventoryLedger("company-1", "2026-02-30", "2026-03-01")).rejects.toThrow();
  expect(supabaseRequest).not.toHaveBeenCalled();
  supabaseRequest.mockResolvedValueOnce([
    { product_catalog_id: "a", business_date: "2026-11-30", quantity_delta: 0.1 },
    { product_catalog_id: "a", business_date: "2026-12-01", quantity_delta: 0.2 },
    { product_catalog_id: "a", business_date: "2026-12-31", quantity_delta: -0.125 },
    { product_catalog_id: "b", business_date: "2026-11-29", quantity_delta: -2 },
  ]).mockResolvedValueOnce([{ id: "a", canonical_name: "합성 A" }, { id: "b", canonical_name: "합성 B" }])
    .mockResolvedValueOnce([{ product_catalog_id: "a", unit_name: "kg" }]);
  const rows = await inventoryLedger("company-1", "2026-12-01", "2026-12-31");
  expect(supabaseRequest.mock.calls[0][0]).toContain("business_date=lte.2026-12-31");
  for (const [path] of supabaseRequest.mock.calls) expect(path).toContain("company_id=eq.company-1");
  expect(rows).toMatchObject([
    { opening: 0.1, received: 0.2, issued: 0.125, closing: 0.175, unit: "kg" },
    { opening: -2, received: 0, issued: 0, closing: -2 },
  ]);
});
