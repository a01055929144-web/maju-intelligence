import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ state: vi.fn(), proof: vi.fn(), prepared: vi.fn(), session: vi.fn(), existing: vi.fn(), member: vi.fn(), createUser: vi.fn(), candidates: vi.fn(),
  phoneMatch: vi.fn(), phoneCompanies: vi.fn(), refresh: vi.fn(), activate: vi.fn(), business: vi.fn(),
  memberProof: vi.fn(), memberPrepared: vi.fn(), memberAccept: vi.fn(), createState: vi.fn() }));
vi.mock("@/lib/auth", () => ({ consumeOAuthState: m.state, getStoreOwnerActivationProof: m.proof, setStoreSession: m.session, storeMemberSessionEnabled: () => true,
  consumeInvitePhoneProof: vi.fn(), getCustomerSession: vi.fn(), getStoreMemberInvitationProof: m.memberProof, setPublicStoreOwnerKakaoProof: vi.fn(), setPublicStoreOwnerProfileProof: vi.fn(),
  setStoreOwnerActivationProof: vi.fn(), setCustomerSession: vi.fn(), setAdminSession: vi.fn(), createOAuthState: m.createState }));
vi.mock("@/lib/store/07-store-owner-provisioning", () => ({ getPreparedStoreOwnerActivation: m.prepared, resolveOrCreateStoreKakaoUser: m.createUser, activateStoreOwner: m.activate,
  publicStoreOwnerOnboardingEnabled: () => false, activatePreopeningStoreOwner: vi.fn(), completePublicStoreOwnerProfile: vi.fn(), publicPreopeningStoreEnabled: () => false,
  STORE_TERMS_VERSION: "x", verifyPublicStoreOwnerOnboardingIntent: vi.fn(), preparePublicStoreOwnerActivation: vi.fn() }));
vi.mock("@/lib/store/07-store-member-feature", () => ({ isStoreMemberCompanyAllowlisted: () => true }));
vi.mock("@/lib/store/08-store-cost-access", () => ({ resolveStoreAuthUserId: m.existing, getStoreCostMemberAccess: vi.fn() }));
vi.mock("@/lib/store/07-store-portal", () => ({ hasAllowedStorePortalMembership: m.member }));
vi.mock("@/lib/store/07-store-phone-link", () => ({ listPhoneLinkCandidates: m.candidates, phoneHasCustomerMatch: m.phoneMatch, phoneLinkCompanyIds: m.phoneCompanies, refreshAppUserPhone: m.refresh }));
vi.mock("@/lib/business-status", () => ({ checkBusinessRegistrationStatusesWithHealth: m.business }));
vi.mock("@/lib/store/07-store-signup-link", () => ({ finalizeStoreSignup: vi.fn() }));
vi.mock("@/lib/store/11-store-direct-signup", () => ({ storeDirectSignupEnabled: () => false }));
vi.mock("@/lib/store/07-store-member-management", () => ({ acceptStoreMemberInvitation: m.memberAccept, getPreparedStoreMemberInvitation: m.memberPrepared }));
vi.mock("@/lib/store/07-store-member-context", () => ({ findSingleActiveStoreAccount: vi.fn() }));
vi.mock("@/lib/store", () => ({ acceptStaffKakaoInvitation: vi.fn(), createPersonalKakaoWorkspace: vi.fn(), linkKakaoToAppUser: vi.fn() }));
import { GET } from "../app/api/auth/kakao/callback/route";

const company = crypto.randomUUID(), storeAccount = crypto.randomUUID(), owner = crypto.randomUUID();
const call = () => GET(new NextRequest("https://store.example.test/api/auth/kakao/callback?code=c&state=s"));
const location = (response: Response) => response.headers.get("location") ?? "";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("KAKAO_CLIENT_ID", "k"); vi.stubEnv("KAKAO_REDIRECT_URI", "https://store.example.test/api/auth/kakao/callback");
  vi.stubGlobal("fetch", vi.fn(async (url: string) => String(url).includes("/oauth/token")
    ? new Response(JSON.stringify({ access_token: "t" }), { status: 200 })
    : new Response(JSON.stringify({ id: 77, kakao_account: { profile: { nickname: "점주" } } }), { status: 200 })));
  m.state.mockResolvedValue({ ok: true, payload: `store-owner:${company}:${storeAccount}` });
  m.session.mockResolvedValue(true); m.member.mockResolvedValue(false); m.existing.mockResolvedValue(null); m.candidates.mockResolvedValue([]);
  m.phoneCompanies.mockReturnValue([]); m.phoneMatch.mockResolvedValue(false); m.proof.mockResolvedValue(null); m.prepared.mockResolvedValue(null);
  m.memberProof.mockResolvedValue(null); m.memberPrepared.mockResolvedValue(null);
});

for (const match of [true, false]) {
  it(match ? "동일 회사 매장으로 로그인한 점주는 원래 문서로 복귀한다" : "타사 매장 세션은 타사의 단가표로 자동 연결되지 않는다", async () => {
    const actor = match ? owner : crypto.randomUUID();
    m.existing.mockResolvedValue(actor);
    m.member.mockResolvedValue(true);
    m.proof.mockResolvedValue({ token: "t".repeat(43), stage: "kakao", returnTo: "/pricing-document#synthetic-a" });
    m.prepared.mockResolvedValue({
      companyId: match ? company : crypto.randomUUID(),
      storeAccountId: match ? storeAccount : crypto.randomUUID(),
      publicOnboarding: true,
    });
    const target = new URL(location(await call()));
    expect(target.pathname).toBe(match ? "/pricing-document" : "/store");
    expect(target.hash).toBe(match ? "#synthetic-a" : "");
    expect(target.searchParams.get("continueOrder")).toBe(match ? "1" : null);
    expect(m.session).toHaveBeenCalledWith(actor);
    expect(m.session).toHaveBeenCalledTimes(1);
    expect(m.createUser).not.toHaveBeenCalled();
  });
}
