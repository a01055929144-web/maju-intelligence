import { beforeEach, describe, expect, it, vi } from "vitest";
import { conversionPlan, validConversionQuantity } from "../domains/inventory/purchase-conversion";
import { supabaseRequest } from "../lib/store";
import { saveUnitConversion } from "../lib/inventory";

vi.mock("../lib/store", () => ({ supabaseRequest: vi.fn() }));

const api = vi.mocked(supabaseRequest);
const input = { productId: "synthetic-item", unitName: " BOX ", masterUnit: "개", baseQuantity: 12, isConfirmed: true, isBase: false };
const product = { id: input.productId, sales_unit: "개", canonical_name: "합성 배" };
const box = { id: "box", unit_name: "box", base_quantity: 12, is_base: false, is_confirmed: true };
const save = () => saveUnitConversion("synthetic-company", input, "합성 담당자");

beforeEach(() => { api.mockReset(); });

describe("매입 단위 환산 등록", () => {
  it.each([0, -1, 0.0001, 1.2345, 1e11, NaN, Infinity])("저장할 수 없는 수량 %s", quantity => {
    expect(validConversionQuantity(quantity)).toBe(false);
  });

  it("첫 등록은 판매 단위 1:1과 매입 환산을 한 번에 저장한다", async () => {
    api.mockResolvedValueOnce([product]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await save();
    expect(api).toHaveBeenCalledTimes(3);
    expect(api.mock.calls[0][0]).toContain("company_id=eq.synthetic-company");
    expect(api.mock.calls[1][0]).toContain("product_catalog_id=eq.synthetic-item");
    const [path, options] = api.mock.calls[2];
    expect(path).toBe("product_unit_conversions");
    expect(options?.method).toBe("POST");
    expect(JSON.parse(String(options?.body))).toMatchObject([
      { company_id: "synthetic-company", product_catalog_id: input.productId, unit_name: "개", base_quantity: 1, is_base: true, is_confirmed: true },
      { company_id: "synthetic-company", product_catalog_id: input.productId, unit_name: "BOX", base_quantity: 12, is_base: false, is_confirmed: true },
    ]);
  });

  it("재시도하면 확인된 같은 환산을 다시 쓰지 않는다", async () => {
    api.mockResolvedValueOnce([product]).mockResolvedValueOnce([box]);
    await save();
    expect(api).toHaveBeenCalledTimes(2);
  });

  it("미확인 건만 회사·상품·기존 행으로 한정해 확인한다", async () => {
    api.mockResolvedValueOnce([product]).mockResolvedValueOnce([{ ...box, is_confirmed: false }]).mockResolvedValueOnce([{ id: "box" }]);
    await save();
    const [path, options] = api.mock.calls[2];
    expect(path).toContain("company_id=eq.synthetic-company&product_catalog_id=eq.synthetic-item&id=eq.box&is_confirmed=eq.false");
    expect(options?.method).toBe("PATCH");
  });

  it("마스터가 바뀌었거나 타 회사 상품이면 저장하지 않는다", async () => {
    for (const products of [[], [{ ...product, sales_unit: "봉" }]]) {
      api.mockResolvedValueOnce(products).mockResolvedValueOnce([]);
      await expect(save()).rejects.toThrow("마스터 단위");
    }
    expect(api).toHaveBeenCalledTimes(4);
  });

  it("기존 수량 충돌·기본 단위 불일치·대소문자 중복을 보류한다", () => {
    expect(() => conversionPlan("개", "BOX", 2, [box])).toThrow("수량");
    expect(() => conversionPlan("개", "BOX", 12, [{ ...box, is_base: true }])).toThrow("기본 단위");
    expect(() => conversionPlan("개", "BOX", 12, [box, { ...box, unit_name: "BOX" }])).toThrow("여러 건");
    expect(conversionPlan("kg", "봉", 0.125, [box]).addBase).toBe(false);
  });
});
