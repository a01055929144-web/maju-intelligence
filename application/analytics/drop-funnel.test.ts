import { afterEach, describe, expect, it, vi } from "vitest";
import { countDropFunnel, dropFunnelEnabled, dropSourceCode, recordDropEvent, resolveDropSource, salesDropRedirectTarget } from "./drop-funnel";

const request = vi.fn();
vi.mock("@/lib/store", () => ({ supabaseRequest: (...args: unknown[]) => request(...args) }));

const company = "11111111-1111-4111-8111-111111111111";
const otherCompany = "22222222-2222-4222-8222-222222222222";
const stop = "33333333-3333-4333-8333-333333333333";
const otherStop = "44444444-4444-4444-8444-444444444444";

afterEach(() => {
  delete process.env.FEATURE_DROP_FUNNEL_COMPANY_IDS;
  request.mockReset();
});

describe("drop funnel source", () => {
  it("is off unless the exact company is allowed", () => {
    expect(dropFunnelEnabled(company)).toBe(false);
    process.env.FEATURE_DROP_FUNNEL_COMPANY_IDS = otherCompany;
    expect(dropFunnelEnabled(company)).toBe(false);
    process.env.FEATURE_DROP_FUNNEL_COMPANY_IDS = company;
    expect(dropFunnelEnabled(company)).toBe(true);
  });

  it("rejects malformed sources without a database read", async () => {
    process.env.FEATURE_DROP_FUNNEL_COMPANY_IDS = company;
    expect(dropSourceCode("not-a-code")).toBeNull();
    expect(await resolveDropSource(company, "not-a-code")).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it("checks company and completed sales status before accepting a source", async () => {
    process.env.FEATURE_DROP_FUNNEL_COMPANY_IDS = company;
    request.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: stop }]);
    expect(await resolveDropSource(company, stop)).toBeNull();
    expect(await resolveDropSource(company, stop)).toBe(stop);
    expect(request.mock.calls[0][0]).toContain(`company_id=eq.${company}&stop_type=eq.sales&status=eq.completed`);
  });

  it("writes a deduplicated QR event without a contact identifier", async () => {
    process.env.FEATURE_DROP_FUNNEL_COMPANY_IDS = company;
    request.mockResolvedValueOnce([{ id: stop }]).mockResolvedValueOnce(undefined);
    expect(await recordDropEvent(company, stop, "view", null)).toBe(true);
    expect(request.mock.calls[1][0]).toContain("on_conflict=company_id,source_stop_id,stage,subject_key");
    expect(request.mock.calls[1][1].body).toContain('"subject_key":"qr"');
  });

  it("preserves the document fragment and skips previews", async () => {
    process.env.FEATURE_DROP_FUNNEL_COMPANY_IDS = company;
    request.mockResolvedValueOnce([{ id: stop }]).mockResolvedValueOnce([{ id: stop }]).mockResolvedValueOnce(undefined);
    const target = "https://example.test/pricing-document#document-token";
    const destination = await salesDropRedirectTarget(company, new Request(`https://example.test/c/acme?sourceCode=${stop}`), target);
    expect(destination.searchParams.get("sourceCode")).toBe(stop);
    expect(destination.hash).toBe("#document-token");
    const calls = request.mock.calls.length;
    const preview = await salesDropRedirectTarget(company, new Request(`https://example.test/c/acme?sourceCode=${stop}`, { headers: { "user-agent": "kakaotalk-scrap" } }), target);
    expect(preview.searchParams.has("sourceCode")).toBe(false);
    expect(request).toHaveBeenCalledTimes(calls);
  });

  it("counts each completed company stop once at each stage", () => {
    const stops = [
      { id: stop, company_id: company, stop_type: "sales", status: "completed" },
      { id: otherStop, company_id: otherCompany, stop_type: "sales", status: "completed" },
    ];
    const events = [
      { company_id: company, source_stop_id: stop, stage: "view" as const },
      { company_id: company, source_stop_id: stop, stage: "view" as const },
      { company_id: otherCompany, source_stop_id: otherStop, stage: "first_order" as const },
    ];
    expect(countDropFunnel(company, stops, events)).toEqual({ dropped: 1, viewed: 1, inquiries: 0, signups: 0, firstOrders: 0 });
  });
});
