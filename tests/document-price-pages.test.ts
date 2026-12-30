import { afterEach, expect, it, vi } from "vitest";
import { fetchDocumentPrices } from "../lib/pricing/fetch-all-price-items";

afterEach(() => vi.unstubAllGlobals());

it("확정 점검에서 뒤 페이지의 품절도 확인하고 전체 가격 조회와 구분한다", async () => {
  const mocked = vi.fn(async (url: string) => {
    const params = new URL(url, "https://synthetic.test").searchParams;
    expect(params.get("companyId")).toBe("synthetic");
    expect(params.get("reviewStock")).toBe("1");
    const page = Number(params.get("page"));
    return Response.json({ page, pageSize: 1, total: 2, items: [{ id: String(page) }], soldOutIds: page === 2 ? ["2"] : [],
      stockEnabled: true, groups: [], categories: [], defaultMargin: 0, defaultRounding: 10 });
  });
  vi.stubGlobal("fetch", mocked);
  const result = await fetchDocumentPrices("synthetic");
  expect(result.soldOutIds).toEqual(new Set(["2"]));
  expect(result.items.map(item => item.id)).toEqual(["1", "2"]);
});

it("품절을 조회하지 못했을 때 빈 목록으로 처리하지 않는다", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ pageSize: 10, total: 0, items: [], groups: [], categories: [], defaultMargin: 0 }));
  await expect(fetchDocumentPrices("synthetic")).rejects.toThrow();
});
