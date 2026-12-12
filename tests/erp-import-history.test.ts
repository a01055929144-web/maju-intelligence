import { afterEach, expect, it, vi } from "vitest";
import { erpImportHistoryKinds, listErpImportHistory } from "@/lib/erp-import/history";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/store", () => ({ supabaseRequest: request }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: () => true }));
vi.mock("@/lib/pricing/feature", () => ({ priceSheetsEnabled: () => true }));

afterEach(() => {
  vi.unstubAllEnvs();
  request.mockReset();
});

it("keeps history off outside the company allowlist", async () => {
  vi.stubEnv("ERP_FILE_INGEST_COMPANY_IDS", "fixture-company");
  const kinds = erpImportHistoryKinds("other-company", true, true);
  expect(kinds).toEqual([]);
  await expect(listErpImportHistory("other-company", kinds)).resolves.toEqual([]);
  expect(request).not.toHaveBeenCalled();
});

it("reads only scoped history metadata for the permitted import kind", async () => {
  vi.stubEnv("ERP_FILE_INGEST_COMPANY_IDS", "fixture-company");
  request.mockResolvedValue([]);
  const kinds = erpImportHistoryKinds("fixture-company", true, false);
  expect(kinds).toEqual(["sales"]);
  await listErpImportHistory("fixture-company", kinds);
  expect(request).toHaveBeenCalledWith(
    "erp_import_executions?select=id,file_kind,source,result,row_count,review_count,created_at&company_id=eq.fixture-company&file_kind=in.(sales)&order=created_at.desc,id.desc&limit=30",
  );
});
