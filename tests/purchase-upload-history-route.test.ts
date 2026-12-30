import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "../app/api/price-sheets/costs/date-batches/route";

const mocks = vi.hoisted(() => ({ scope: vi.fn(), enabled: vi.fn(), can: vi.fn(), uploads: vi.fn(), documents: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.scope }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: () => true }));
vi.mock("@/lib/pricing/feature", () => ({ priceSheetsEnabled: () => true }));
vi.mock("@/domains/pricing/access", () => ({ canManagePriceSheets: mocks.can }));
vi.mock("../lib/pricing/purchase-cost-date", () => ({ purchaseDateEnabled: mocks.enabled }));
vi.mock("../lib/pricing/purchase-upload-history", () => ({ purchaseUploads: mocks.uploads, purchaseUploadDocuments: mocks.documents }));
vi.mock("../lib/pricing/purchase-import-recovery", () => ({}));
vi.mock("../lib/pricing/purchase-documents", () => ({}));

const company = "11111111-1111-4111-8111-111111111111";
const batch = "22222222-2222-4222-8222-222222222222";
function get(query = "") {
  return GET(new NextRequest(`http://localhost/api/price-sheets/costs/date-batches?uploads=1&companyId=${company}${query}`));
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.scope.mockResolvedValue({ ok: true, companyId: company, customerSession: { name: "합성 담당자" } });
  mocks.enabled.mockReturnValue(true);
  mocks.can.mockReturnValue(true);
});

it("기능 OFF·회사 불일치·가격표 권한 없음은 원본을 조회하지 않는다", async () => {
  mocks.enabled.mockReturnValueOnce(false);
  expect((await get()).ok).toBe(false);
  expect(mocks.scope).not.toHaveBeenCalled();
  mocks.scope.mockResolvedValueOnce({ ok: true, companyId: "other" });
  expect((await get()).ok).toBe(false);
  mocks.can.mockReturnValueOnce(false);
  expect((await get("&batchId=" + batch)).status).toBe(403);
  expect(mocks.uploads).not.toHaveBeenCalled();
  expect(mocks.documents).not.toHaveBeenCalled();
});

it("저장 묶음 번호와 페이지를 검증하고 회사 이력은 캐시하지 않는다", async () => {
  for (const qs of ["&page=-1", "&page=0.5", "&batchId=bad", "&batchId="]) expect((await get(qs)).status).toBe(400);
  expect(mocks.uploads).not.toHaveBeenCalled();
  mocks.uploads.mockResolvedValueOnce({ uploads: [], more: false });
  const response = await get("&page=1");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(mocks.uploads).toHaveBeenCalledWith(company, 1);
  mocks.documents.mockResolvedValueOnce(null);
  expect((await get("&batchId=" + batch)).status).toBe(404);
  expect(mocks.documents).toHaveBeenCalledWith(company, batch);
});
