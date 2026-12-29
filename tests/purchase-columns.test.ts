import { expect, it, vi } from "vitest";
import { buildPurchaseSheet } from "../domains/pricing/purchase-import";
import { purchaseColumnKey, readPurchaseColumns } from "../lib/pricing/purchase-columns";

it("같은 회사와 머리글에만 마지막으로 저장한 선택을 적용한다", () => {
  const sheet = buildPurchaseSheet([["품명", "단가", "합계"], ["합성", "120", "240"]]);
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => values.get(key) ?? null });
  try {
    const key = purchaseColumnKey("a", sheet);
    values.set(key, JSON.stringify({ name: 0, cost: 2 }));
    expect(readPurchaseColumns("a", sheet)).toEqual({ name: 0, cost: 2 });
    expect(readPurchaseColumns("b", sheet)).toBeUndefined();
    expect(readPurchaseColumns("a", buildPurchaseSheet([["단가", "품명", "합계"]]))).toBeUndefined();
    values.set(key, JSON.stringify({ name: 0, cost: 1 }));
    expect(readPurchaseColumns("a", sheet)?.cost).toBe(1);
    values.set(key, JSON.stringify({ name: 0, cost: 0 }));
    expect(readPurchaseColumns("a", sheet)).toBeUndefined();
  } finally { vi.unstubAllGlobals(); }
});
