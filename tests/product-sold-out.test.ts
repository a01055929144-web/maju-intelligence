import { afterEach, describe, expect, test, vi } from "vitest";
import { productSoldOutEnabled, readSoldOutProductIds, soldOutViolations } from "../lib/pricing/product-sold-out";

const A = "00000000-0000-4000-8000-0000000000a1", B = "00000000-0000-4000-8000-0000000000b1", C = "00000000-0000-4000-8000-0000000000c1";
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("12/15 상품 품절", () => {
  test("기능은 회사 allowlist(기본 꺼짐)", () => {
    expect(productSoldOutEnabled("company-a")).toBe(false);
    vi.stubEnv("FEATURE_PRODUCT_SOLD_OUT_COMPANY_IDS", "company-b, company-a");
    expect(productSoldOutEnabled("company-a")).toBe(true);
  });
  test("꺼진 회사는 DB를 읽지 않고 빈 결과", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    expect((await readSoldOutProductIds("company-a", [A])).size).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  test("새로 담거나 늘린 품절 품목만 막고, 수정 주문의 원래 수량까지는 둔다", () => {
    const soldOut = new Set([A, B]);
    expect(soldOutViolations([{ productId: A, quantity: 1 }, { productId: C, quantity: 3 }], soldOut)).toEqual([A]);
    expect(soldOutViolations([{ productId: A, quantity: 2 }, { productId: B, quantity: 1 }], soldOut, new Map([[A, 2], [B, 0.5]]))).toEqual([B]);
    expect(soldOutViolations([{ productId: A, quantity: 1 }, { productId: A, quantity: 1 }], soldOut, new Map([[A, 2]]))).toEqual([]);
  });
});
