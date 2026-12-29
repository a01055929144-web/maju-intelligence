import { beforeEach, describe, expect, it, vi } from "vitest";
import { pickAutoSaveInstagramHandle, type InstagramCandidate } from "../domains/lead/instagram-discovery";

const mocks = vi.hoisted(() => ({ discover: vi.fn(), identity: vi.fn(), update: vi.fn(), enrich: vi.fn() }));
vi.mock("../lib/instagram-discovery", () => ({ discoverInstagramCandidates: mocks.discover }));
vi.mock("../lib/store", () => ({
  enrichPermitLeadExternalInfo: mocks.enrich,
  getPermitLeadIdentityForCompany: mocks.identity,
  supabaseRequest: vi.fn(),
  updatePermitLeadProfile: mocks.update
}));

const candidate = (handle: string, patch: Partial<InstagramCandidate> = {}): InstagramCandidate => ({
  confidence: "strong", evidence: [], handle, mentions: 2, nameMatched: true, regionMatched: true, score: 10, ...patch
});

describe("pickAutoSaveInstagramHandle", () => {
  it("saves only when exactly one strong candidate matches name and region", () => {
    expect(pickAutoSaveInstagramHandle([candidate("hong_sinchon"), candidate("other", { confidence: "candidate", regionMatched: false })])).toBe("@hong_sinchon");
    expect(pickAutoSaveInstagramHandle([candidate("a_store"), candidate("b_store")])).toBeNull();
    expect(pickAutoSaveInstagramHandle([candidate("a_store", { regionMatched: false })])).toBeNull();
    expect(pickAutoSaveInstagramHandle([])).toBeNull();
  });
});

describe("executeLeadBulkItem instagram", () => {
  const item = { action: "instagram_candidates" as const, companyId: "company", id: "item", jobId: "job", leadId: "lead" };
  beforeEach(() => { vi.clearAllMocks(); mocks.update.mockResolvedValue({ ok: true }); });

  it("auto-saves a single certain handle when the lead has none", async () => {
    const { executeLeadBulkItem } = await import("../lib/lead-bulk-enrichment");
    mocks.identity.mockResolvedValue({ businessName: "테스트곱창", id: "lead" });
    mocks.discover.mockResolvedValue({ candidates: [candidate("test_gopchang")], documentCount: 3, ok: true, queries: [] });
    await expect(executeLeadBulkItem(item)).resolves.toMatchObject({ autoSavedHandle: "@test_gopchang" });
    expect(mocks.update).toHaveBeenCalledWith("company", "lead", { instagramUrl: "@test_gopchang" }, expect.objectContaining({ source: "manual" }));
  });

  it("never overwrites a saved handle and leaves ambiguous results for people", async () => {
    const { executeLeadBulkItem } = await import("../lib/lead-bulk-enrichment");
    mocks.identity.mockResolvedValue({ businessName: "테스트곱창", id: "lead", instagramUrl: "@already" });
    mocks.discover.mockResolvedValue({ candidates: [candidate("test_gopchang")], documentCount: 3, ok: true, queries: [] });
    await expect(executeLeadBulkItem(item)).resolves.toMatchObject({ autoSavedHandle: null });
    mocks.identity.mockResolvedValue({ businessName: "테스트곱창", id: "lead" });
    mocks.discover.mockResolvedValue({ candidates: [candidate("one"), candidate("two")], documentCount: 3, ok: true, queries: [] });
    await expect(executeLeadBulkItem(item)).resolves.toMatchObject({ autoSavedHandle: null });
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
