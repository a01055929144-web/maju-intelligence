import { expect, it, vi } from "vitest";
import { patchCatalogField } from "../lib/product-catalog-admin";
const request = vi.hoisted(() => vi.fn());
vi.mock("../lib/store", () => ({ supabaseRequest: request }));

it("회사 안에서 선택한 열만 수정하고 전체 수정·다른 필드는 차단한다", async () => {
  const company = crypto.randomUUID(), id = crypto.randomUUID();
  request.mockResolvedValueOnce([{ id }]);
  expect(await patchCatalogField(company, [id], "taxType", "exempt")).toEqual([id]);
  expect(request.mock.calls[0][0]).toContain("company_id=eq." + company + "&id=in.(" + id + ")");
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ tax_type: "exempt" });
  await expect(patchCatalogField(company, [], "salesUnit", "EA")).rejects.toThrow();
  await expect(patchCatalogField(company, [id], "purchase_price", "0")).rejects.toThrow();
  await expect(patchCatalogField(company, [id], "taxType", "bad")).rejects.toThrow();
  expect(request).toHaveBeenCalledTimes(1);
});
