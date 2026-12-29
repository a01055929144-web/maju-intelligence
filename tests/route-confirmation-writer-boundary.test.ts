import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("CX-162 route confirmation writer boundary", () => {
  it("keeps manual route confirmation on the shared locked RPC", () => {
    const source = readFileSync(new URL("../domains/route/infrastructure/route-confirmation.ts", import.meta.url), "utf8");
    const legacyStore = readFileSync(new URL("../lib/store.ts", import.meta.url), "utf8");
    expect(source).toContain('supabaseRequest("rpc/write_route_plan_confirmation"');
    expect(source).not.toContain('supabaseRequest("route_plan_confirmations?on_conflict=');
    expect(legacyStore).not.toContain("saveRouteOrderConfirmation");
  });
});
