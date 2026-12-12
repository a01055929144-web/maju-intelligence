import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/store", () => ({ supabaseRequest: request }));

import { temporaryTodayFilter } from "../app/api/mobile/temporary-access";

describe("R30 temporary staff assignment boundary", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T01:00:00Z"));
    request.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it("limits temporary staff to today's assigned stops", async () => {
    request.mockResolvedValue([{ permission_role: "temporary" }]);
    await expect(temporaryTodayFilter("company", "user")).resolves.toBe("&route_date=eq.2026-12-02");
    expect(request).toHaveBeenCalledWith(expect.stringContaining("company_members?select=permission_role"));
  });

  it("keeps the existing date behavior for regular staff", async () => {
    request.mockResolvedValue([{ permission_role: "staff" }]);
    await expect(temporaryTodayFilter("company", "user")).resolves.toBe("");
  });

  it("applies the boundary to every mobile delivery and field-record write path", () => {
    for (const file of [
      "app/api/mobile/driver-sales-stops/route.ts",
      "app/api/mobile/driver-stop-outcomes/route.ts",
      "app/api/mobile/driver-visit-materials/route.ts",
      "app/api/mobile/driver-visit-materials/photo/route.ts",
    ]) expect(readFileSync(file, "utf8")).toContain("temporaryTodayFilter");
  });
});
