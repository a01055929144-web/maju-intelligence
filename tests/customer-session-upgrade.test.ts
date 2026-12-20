import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  account: { mustChangePassword: false, sessionVersion: 1, status: "active" },
  claimedVersion: 2 as number | null,
  values: new Map<string, string>(),
  writable: false
}));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    delete: (name: string) => state.values.delete(name),
    get: (name: string) => state.values.has(name) ? { value: state.values.get(name) } : undefined,
    set: (name: string, value: string) => {
      if (!state.writable) throw new Error("Cookies can only be modified in a Route Handler or Server Action.");
      state.values.set(name, value);
    }
  }))
}));
vi.mock("../lib/store", () => ({
  getActiveCustomerMembership: vi.fn(async () => ({ active: true, role: "owner" })),
  getAppUserAccountState: vi.fn(async () => state.account),
  getAppUserLoginCredential: vi.fn(), getAuthCredentials: vi.fn(), getCustomerLoginCredentials: vi.fn(),
  getCompanySettings: vi.fn(async () => ({ name: "합성 회사" })),
  getCustomerWorkspaces: vi.fn(), getManagedAdminAccountCount: vi.fn(), updateAdminPasswordHash: vi.fn(),
  updateCustomerPasswordHash: vi.fn(), updateCustomerUserLastLogin: vi.fn()
}));
vi.mock("../lib/feature-flags", () => ({ isFeatureEnabled: vi.fn((feature) => feature === "ACCOUNT_LOGIN_V2") }));
vi.mock("../lib/order-fulfillment-feature", () => ({ orderFulfillmentEnabled: vi.fn(() => false) }));
vi.mock("../lib/store/07-account-login", () => ({
  claimLegacyCustomerSessionUpgrade: vi.fn(async () => state.claimedVersion)
}));
vi.mock("../lib/store/07-staff-access", () => ({
  getStaffAccessState: vi.fn(async () => ({ active: true, duties: [], rolePermissionGroup: null, rolePermissions: [] }))
}));

import { getCustomerSession, setCustomerSession, upgradeLegacyCustomerSession, type CustomerSession } from "../lib/auth";

const secret = "synthetic-customer-session-secret";
const baseSession: CustomerSession = {
  appRole: "customer_user", companyId: "00000000-0000-4000-8000-000000000001", companyName: "합성 회사",
  email: "", name: "합성 사용자", role: "owner", userId: "00000000-0000-4000-8000-000000000002",
  workspaceRole: "owner", workspaceType: "company"
};

function encode(session: CustomerSession) {
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${payload}.${createHash("sha256").update(`${payload}.${secret}`).digest("hex")}`;
}

function decode(value: string) {
  return JSON.parse(Buffer.from(value.split(".")[0], "base64url").toString("utf8")) as CustomerSession;
}

beforeEach(() => {
  vi.stubEnv("ADMIN_SESSION_SECRET", secret);
  vi.stubEnv("ACCOUNT_LOGIN_V2_ENABLED", "true");
  state.account = { mustChangePassword: false, sessionVersion: 1, status: "active" };
  state.claimedVersion = 2;
  state.values.clear();
  state.values.set("maju_customer_session", encode(baseSession));
  state.writable = false;
});

describe("legacy customer session upgrade", () => {
  it("lets a valid legacy cookie enter a server page without writing cookies", async () => {
    const session = await getCustomerSession();
    expect(session).toMatchObject({ userId: baseSession.userId });
    expect(session).not.toHaveProperty("sessionVersion");
  });

  it("rotates and writes the upgraded cookie only at a writable response boundary", async () => {
    const legacy = await getCustomerSession();
    state.writable = true;
    const upgraded = await upgradeLegacyCustomerSession(legacy!);
    expect(upgraded.sessionVersion).toBe(2);
    expect(decode(state.values.get("maju_customer_session")!).sessionVersion).toBe(2);
  });

  it("claims and writes the legacy cookie through the customer me route handler", async () => {
    state.writable = true;
    const { GET } = await import("../app/api/customer/me/route");
    const response = await GET(new Request("https://example.test/api/customer/me", { headers: { "x-maju-shell": "1" } }));
    expect(response.status).toBe(200);
    expect(decode(state.values.get("maju_customer_session")!).sessionVersion).toBe(2);
  });

  it("rejects the saved legacy cookie after its one-time version claim and rejects versioned mismatches", async () => {
    const original = state.values.get("maju_customer_session")!;
    state.account.sessionVersion = 2;
    state.values.set("maju_customer_session", original);
    await expect(getCustomerSession()).resolves.toBeNull();
    state.values.set("maju_customer_session", encode({ ...baseSession, sessionVersion: 1 }));
    await expect(getCustomerSession()).resolves.toBeNull();
  });

  it("keeps Kakao-only sessions versioned without requiring a password or login id", async () => {
    state.account.sessionVersion = 2;
    state.writable = true;
    await setCustomerSession({ ...baseSession, sessionVersion: 2 });
    expect(decode(state.values.get("maju_customer_session")!)).toMatchObject({ email: "", sessionVersion: 2 });
    state.writable = false;
    await expect(getCustomerSession()).resolves.toMatchObject({ email: "", sessionVersion: 2 });
  });
});
