import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isValidLoginId, normalizeLoginId, validateAccountPassword } from "../domains/organization/account-login";

describe("WO-21 account login rules", () => {
  it("normalizes and validates the documented login id format", () => {
    expect(normalizeLoginId("  Owner_01 ")).toBe("owner_01");
    expect(isValidLoginId("owner_01")).toBe(true);
    expect(isValidLoginId("Owner-01")).toBe(false);
    expect(isValidLoginId("abc")).toBe(false);
  });

  it("requires at least four password characters (11/3 decision; lockout stays on)", () => {
    expect(validateAccountPassword("123")).toBe(false);
    expect(validateAccountPassword("1234")).toBe(true);
  });

  it("keeps login-id auth behind the default-off flag and revalidates session versions", () => {
    const auth = readFileSync(resolve(process.cwd(), "lib/auth.ts"), "utf8");
    const env = readFileSync(resolve(process.cwd(), ".env.example"), "utf8");
    expect(env).toContain("ACCOUNT_LOGIN_V2_ENABLED=false");
    expect(env).toContain("NEXT_PUBLIC_ACCOUNT_LOGIN_V2_ENABLED=false");
    expect(auth).toContain("if (accountLoginV2Enabled())");
    expect(auth).toContain("state.sessionVersion !== session.sessionVersion");
    expect(auth).toContain("state.mustChangePassword && !options.allowPasswordChange");
  });

  it("enforces invite expiry and phone last-four verification only in WO-21 mode", () => {
    const store = readFileSync(resolve(process.cwd(), "lib/store.ts"), "utf8");
    expect(store).toContain("if (accountLoginV2Enabled())");
    expect(store).toContain("new Date(invitation.expires_at).getTime() <= Date.now()");
    expect(store).toContain("expectedLastFour !== actualLastFour");
  });

  it("puts login id first, keeps Kakao as simple login, and drops the recent email fill", () => {
    const login = readFileSync(resolve(process.cwd(), "app/dashboard/login/page.tsx"), "utf8");
    expect(login).toContain("운영 계정");
    expect(login).toContain("아이디 또는 이메일로 로그인");
    expect(login).toContain("카카오로 간편 로그인");
    expect(login).toContain("<OAuthLoginButtons />");
    expect(login).not.toContain("채우기");
    expect(login).not.toContain("maju_recent_customer_login");
    expect(login).toContain("최근 사용");
  });

  it("keeps existing email-only accounts usable during the login-id transition", () => {
    const store = readFileSync(resolve(process.cwd(), "lib/store.ts"), "utf8");
    const adminLogin = readFileSync(resolve(process.cwd(), "app/admin/login/page.tsx"), "utf8");
    expect(store).toContain("login_id.eq.${encodeURIComponent(normalized)},email.eq.${encodeURIComponent(normalized)}");
    expect(store).toContain("loginId: row.login_id || row.email || normalized");
    expect(store).not.toContain("if (!row?.login_id || !row.password_hash) return null");
    expect(adminLogin).toContain("아이디 또는 이메일");
  });

  it("upgrades one valid legacy cookie and preserves the upgraded version through session observation", () => {
    const auth = readFileSync(resolve(process.cwd(), "lib/auth.ts"), "utf8");
    expect(auth).toContain("session.sessionVersion !== undefined && state.sessionVersion !== session.sessionVersion");
    expect(auth).toContain("if (session.sessionVersion === undefined)");
    expect(auth).toContain("session = { ...session, mustChangePassword: state.mustChangePassword, sessionVersion: state.sessionVersion }");
    expect(auth).toContain("sessionToStore = {\n      ...sessionToStore,");
  });

  it("lists passwordless Kakao accounts and reuses temporary-password issuance", () => {
    const store = readFileSync(resolve(process.cwd(), "lib/store.ts"), "utf8");
    const panel = readFileSync(resolve(process.cwd(), "app/admin/accounts/managed-accounts-panel.tsx"), "utf8");
    expect(store).toContain("select=id,email,login_id,name,password_hash,role,status,session_version");
    expect(store).not.toContain("&login_id=not.is.null&order=name.asc");
    expect(panel).toContain('account.hasPassword ? "재설정" : "임시 비밀번호 발급"');
  });

  it("ships a read-only readiness check that never prints account values", () => {
    const script = readFileSync(resolve(process.cwd(), "scripts/check-account-login-readiness.mjs"), "utf8");
    expect(script).toContain("select=password_hash,login_id,kakao_user_id");
    expect(script).not.toMatch(/select=[^\n`]*(email|name|phone)/);
    expect(script).not.toMatch(/method:\s*["'](?:POST|PATCH|PUT|DELETE)/);
    expect(script).toContain("account: index + 1");
  });

  it("does not ship a default administrator id or password", () => {
    const auth = readFileSync(resolve(process.cwd(), "lib/auth.ts"), "utf8");
    const store = readFileSync(resolve(process.cwd(), "lib/store.ts"), "utf8");
    const env = readFileSync(resolve(process.cwd(), ".env.example"), "utf8");
    expect(`${auth}\n${store}`).not.toContain("maju-admin-2026");
    expect(`${auth}\n${store}`).not.toContain("admin@maju.local");
    expect(env).toMatch(/^ADMIN_EMAIL=\r?$/m);
    expect(env).toMatch(/^ADMIN_PASSWORD=\r?$/m);
  });

  it("uses permission-group language without the deprecated casual-worker label", () => {
    const staffAccess = readFileSync(resolve(process.cwd(), "domains/organization/staff-access.ts"), "utf8");
    const workspace = readFileSync(resolve(process.cwd(), "lib/workspace.ts"), "utf8");
    expect(`${staffAccess}\n${workspace}`).not.toContain("알바");
    expect(staffAccess).toContain('temporary: "임시 직원"');
  });
});

describe("change password form (11/3 fix)", () => {
  it("lets the browser accept 4-character passwords and routes back by account type", () => {
    const page = readFileSync(resolve(process.cwd(), "app/change-password/page.tsx"), "utf8");
    const route = readFileSync(resolve(process.cwd(), "app/api/auth/change-password/route.ts"), "utf8");
    expect(page).toContain("minLength={4}");
    expect(page).not.toContain("minLength={10}");
    expect(route).toContain('"/admin/login"');
  });
});
