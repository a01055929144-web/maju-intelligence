import { afterEach, describe, expect, it, vi } from "vitest";

const db = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/store", () => ({ supabaseRequest: (...args: unknown[]) => db(...args), getCompanyLeadSearchRegions: vi.fn(), addCompanyLeadSearchRegion: vi.fn(),
  encodeStoragePath: (p: string) => p, getSupabaseConfig: () => null, isProductionStoreConfigured: () => true, normalizeSelectableSalesArea: vi.fn(), sanitizeStorageFilename: (n: string) => n, supabaseStorageRequest: vi.fn() }));

import { GET } from "../app/api/company-logo/[companyId]/route";

const company = "04ebb7bb-8da0-4723-8211-f2a947939344";
const call = (id: string) => GET(new Request(`https://x.test/api/company-logo/${id}`), { params: Promise.resolve({ companyId: id }) });

describe("회사 로고 공개 경로", () => {
  afterEach(() => { vi.unstubAllEnvs(); db.mockReset(); });
  it("기능이 꺼진 회사는 회사 정보를 읽지 않고 404", async () => {
    expect((await call(company)).status).toBe(404);
    expect(db).not.toHaveBeenCalled();
  });
  it("회사 id 형식이 아니면 404", async () => {
    vi.stubEnv("FEATURE_COMPANY_LOGO_COMPANY_IDS", company);
    expect((await call("../etc")).status).toBe(404);
    expect(db).not.toHaveBeenCalled();
  });
  it("켜져 있어도 로고 경로가 그 회사 폴더가 아니면 404", async () => {
    vi.stubEnv("FEATURE_COMPANY_LOGO_COMPANY_IDS", company);
    db.mockResolvedValueOnce([{ logo_path: "other-company/profile/logo_path/x.png" }]);
    expect((await call(company)).status).toBe(404);
  });
});
