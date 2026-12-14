import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const run = vi.hoisted(() => vi.fn());
vi.mock("@/lib/lead-industry-kakao", () => ({ runLeadIndustryBatch: run }));

describe("리드 업종 자동 실행 크론", () => {
  afterEach(() => { vi.unstubAllEnvs(); run.mockReset(); vi.resetModules(); });
  const call = async (auth?: string, mode = "") => {
    const { GET } = await import("../app/api/cron/lead-industry/route");
    return GET(new NextRequest(`http://localhost/api/cron/lead-industry${mode}`, { headers: auth ? { authorization: auth } : {} }));
  };

  it("rejects calls without the secret", async () => {
    vi.stubEnv("GOV_SYNC_CRON_SECRET", "s3cret");
    expect((await call()).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it("runs Kakao matching only for flagged companies until done", async () => {
    vi.stubEnv("GOV_SYNC_CRON_SECRET", "s3cret");
    vi.stubEnv("FEATURE_LEAD_KAKAO_INDUSTRY_COMPANY_IDS", "company-a");
    run.mockResolvedValueOnce({ read: 15, changed: 3, matched: 10, notFound: 5, nextCursor: "c1", samples: [] })
      .mockResolvedValueOnce({ read: 4, changed: 1, matched: 2, notFound: 2, nextCursor: null, samples: [] });
    const response = await call("Bearer s3cret");
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ companyId: "company-a", mode: "kakao_match", apply: true }));
    expect(body.results[0]).toMatchObject({ batches: 2, read: 19, changed: 4, done: true });
    expect(JSON.stringify(body)).not.toContain("company-a");
  });
});
