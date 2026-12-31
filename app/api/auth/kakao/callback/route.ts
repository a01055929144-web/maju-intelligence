import { assignSignupCatalog } from "@/lib/pricing/catalog-signup";
import { finalizeStoreSignup } from "@/lib/store/07-store-signup-link";
import { normalizeOwnerMobile } from "@/domains/store/owner-phone";
import { listPhoneLinkCandidates, phoneHasCustomerMatch, phoneLinkCompanyIds, refreshAppUserPhone } from "@/lib/store/07-store-phone-link";
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { consumeInvitePhoneProof, consumeOAuthState, getCustomerSession, getStoreMemberInvitationProof, getStoreOwnerActivationProof,
  setCustomerSession, setPublicStoreOwnerProfileProof, setStoreSession, storeMemberSessionEnabled } from "@/lib/auth";
import { isStoreMemberCompanyAllowlisted } from "@/lib/store/07-store-member-feature";
import { checkBusinessRegistrationStatusesWithHealth } from "@/lib/business-status";
import { acceptStaffKakaoInvitation, createPersonalKakaoWorkspace, getCustomerWorkspaces, linkKakaoToAppUser } from "@/lib/store";
import { getStoreCostMemberAccess, resolveStoreAuthUserId } from "@/lib/store/08-store-cost-access";
import { hasAllowedStorePortalMembership } from "@/lib/store/07-store-portal";
import { storeDirectSignupEnabled } from "@/lib/store/11-store-direct-signup";
import { activateStoreOwner, getPreparedStoreOwnerActivation, publicStoreOwnerOnboardingEnabled,
  resolveOrCreateStoreKakaoUser } from "@/lib/store/07-store-owner-provisioning";
import { acceptStoreMemberInvitation, getPreparedStoreMemberInvitation } from "@/lib/store/07-store-member-management";
import { findSingleActiveStoreAccount } from "@/lib/store/07-store-member-context";
import { normalizeWorkspaceRole } from "@/lib/workspace";
import { isMajuStoreAppRequest, MAJU_STORE_APP_ORIGIN, MAJU_STORE_KAKAO_CALLBACK } from "@/lib/maju-store-app";

export const dynamic = "force-dynamic";

type KakaoTokenResponse = {
  access_token?: string;
  error?: string;
  error_description?: string;
};

type KakaoUserResponse = {
  id?: number;
  kakao_account?: {
    email?: string;
    phone_number?: string;
    profile?: {
      nickname?: string;
      profile_image_url?: string;
    };
  };
  properties?: {
    nickname?: string;
    profile_image?: string;
  };
};

/** CX-146: 카카오 번호가 거래처 '점주 휴대폰'과 같아 연결할 매장이 있으면 확인 화면으로 보낸다(플래그 회사만). 없거나 실패하면 null — 기존 로그인 흐름을 막지 않는다. */
async function phoneLinkRedirect(requestUrl: string, kakaoUser: KakaoUserResponse, existingAuthUserId: string | null) {
  const kakaoPhone = normalizeOwnerMobile(kakaoUser.kakao_account?.phone_number);
  if (!kakaoPhone) return null;
  try {
    const phoneUserId = existingAuthUserId ?? (phoneLinkCompanyIds().length && await phoneHasCustomerMatch(kakaoPhone)
      ? await resolveOrCreateStoreKakaoUser({ avatarUrl: kakaoUser.kakao_account?.profile?.profile_image_url || kakaoUser.properties?.profile_image,
        email: kakaoUser.kakao_account?.email, kakaoUserId: String(kakaoUser.id),
        name: kakaoUser.kakao_account?.profile?.nickname || kakaoUser.properties?.nickname, phoneNumber: kakaoUser.kakao_account?.phone_number }) : null);
    if (!phoneUserId) return null;
    await refreshAppUserPhone(phoneUserId, kakaoPhone);
    if ((await listPhoneLinkCandidates(phoneUserId)).some(candidate => candidate.state === "linkable") && await setStoreSession(phoneUserId))
      return NextResponse.redirect(new URL("/store/phone-link", requestUrl));
  } catch { /* 번호 연결이 실패해도 기존 로그인 흐름을 막지 않는다 */ }
  return null;
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code") || "";
  const rawState = request.nextUrl.searchParams.get("state") || "";
  const { ok: stateOk, payload: statePayload } = await consumeOAuthState(rawState);
  const linkMode = stateOk && statePayload === "link";
  const storeOwnerMatch = stateOk ? statePayload.match(/^store-owner:([0-9a-f-]{36}):([0-9a-f-]{36})$/i) : null;
  const storeOwnerMode = Boolean(storeOwnerMatch);
  const storeInviteMatch = stateOk ? statePayload.match(/^store-invite:([0-9a-f-]{36}):([0-9a-f-]{36})$/i) : null;
  const storeInviteMode = Boolean(storeInviteMatch);
  const storeMatch = stateOk ? statePayload.match(/^store:([0-9a-f-]{36}):([0-9a-f-]{36})$/i) : null;
  const storeMode = Boolean(storeMatch);
  const storePortalMode = stateOk && statePayload === "store-portal";
  const storeFlow = storeMode || storeOwnerMode || storeInviteMode || storePortalMode;
  const storeAppHost = isMajuStoreAppRequest(request);
  const returnBase = storeAppHost ? MAJU_STORE_APP_ORIGIN : request.url;
  const storeCompanyId = storeOwnerMatch?.[1] || storeInviteMatch?.[1] || storeMatch?.[1] || "";
  const inviteCode = stateOk && statePayload !== "personal" && !linkMode && !storeFlow ? statePayload : "";

  if (!stateOk) {
    // 매장 로그인인데 확인 쿠키가 없거나 10분이 지난 경우(다른 앱·브라우저로 돌아옴 등): 직원 가입 화면이 아니라 매장 화면에서 다시 시도하게 한다.
    if (storeAppHost || /^store(-portal$|-owner:|-invite:|:)/.test(rawState.slice(rawState.indexOf(".") + 1))) return redirectStore(returnBase, "store_login_expired");
    return redirectJoin(returnBase, "", "invalid_oauth_state");
  }
  if (storeAppHost && !storeFlow) return redirectStore(returnBase, "store_login_unavailable");
  if (storeFlow && !storeMemberSessionEnabled()) return redirectStore(returnBase, "store_login_unavailable");
  if (storeFlow && !storePortalMode && !isStoreMemberCompanyAllowlisted(storeCompanyId)) return redirectStore(returnBase, "store_login_unavailable");
  if (!code) {
    return storeFlow ? redirectStore(returnBase, "missing_kakao_code") : redirectJoin(returnBase, inviteCode, "missing_kakao_code");
  }

  try {
    const redirectUri = storeAppHost ? MAJU_STORE_KAKAO_CALLBACK : process.env.KAKAO_REDIRECT_URI;
    const token = await exchangeKakaoCode(code, redirectUri);
    if (!token.access_token) {
      return storeFlow ? redirectStore(returnBase, "kakao_token_failed") : redirectJoin(returnBase, inviteCode, token.error || "kakao_token_failed");
    }

    const kakaoUser = await getKakaoUser(token.access_token);
    if (!kakaoUser.id) {
      return storeFlow ? redirectStore(returnBase, "kakao_user_failed") : redirectJoin(returnBase, inviteCode, "kakao_user_failed");
    }

    if (storeOwnerMode) {
      const proof = await getStoreOwnerActivationProof({ consume: true });
      const activation = proof ? await getPreparedStoreOwnerActivation(proof.token) : null;
      const proofMatches = Boolean(proof && activation && storeOwnerMatch && !(activation.companyId !== storeOwnerMatch[1] || activation.storeAccountId !== storeOwnerMatch[2]));
      // CX-145 P1-2: 이미 가입한 점주가 단가표 공개 화면의 "이 단가로 주문 시작"으로 들어오면 개통 화면 대신 자기 매장으로 보낸다.
      // 건너뛰는 경우는 ① 개통 증명이 없거나 안 맞을 때 ② 증명이 단가표 공개 신규 가입(publicOnboarding)일 때뿐이다.
      // 거래처 초대(증명이 맞고 publicOnboarding이 아님)는 기존 점주(다른 매장 점주 포함)도 아래 개통까지 그대로 진행한다.
      const skipActivation = !proofMatches || Boolean(activation?.publicOnboarding);
      const existingOwnerId = skipActivation ? await resolveStoreAuthUserId(String(kakaoUser.id)) : null;
      // 12/31 대표 "카카오 가입이 안 됨": 다른 고객사 매장 점주가 새 고객사 단가표로 가입하면, 그 회사 매장이 없는데도
      // '이미 가입한 점주'로 보고 단가표로 돌려보내 가입이 끝나지 않았다. 개통 증명이 있으면 그 회사 매장이 있을 때만 건너뛴다.
      if (existingOwnerId && await hasAllowedStorePortalMembership(existingOwnerId, proofMatches ? activation?.companyId : undefined)) {
        if (!(await setStoreSession(existingOwnerId))) return redirectStore(returnBase, "store_login_unavailable");
        return NextResponse.redirect(new URL(proofMatches && proof?.returnTo ? proof.returnTo.replace("/pricing-document#", "/pricing-document?continueOrder=1#") : "/store", returnBase));
      }
      if (skipActivation) {
        const phoneRedirect = await phoneLinkRedirect(returnBase, kakaoUser, existingOwnerId);
        if (phoneRedirect) return phoneRedirect;
        if (!proofMatches) return NextResponse.redirect(new URL("/store", returnBase)); // 개통 증명 없이 열림: 오류 대신 "카카오로 로그인" 화면
      }
      if (!proof || !activation) return NextResponse.redirect(new URL("/store", returnBase));
      if (activation.expectedPhone && normalizeOwnerMobile(kakaoUser.kakao_account?.phone_number) !== activation.expectedPhone)
        return redirectStore(returnBase, "store_activation_phone_mismatch");
      const authUserId = await resolveOrCreateStoreKakaoUser({
        avatarUrl: kakaoUser.kakao_account?.profile?.profile_image_url || kakaoUser.properties?.profile_image,
        email: kakaoUser.kakao_account?.email, kakaoUserId: String(kakaoUser.id),
        name: kakaoUser.kakao_account?.profile?.nickname || kakaoUser.properties?.nickname,
        phoneNumber: kakaoUser.kakao_account?.phone_number
      });
      if (!authUserId) return redirectStore(returnBase, "store_activation_required");
      if (proof.stage === "kakao" && proof.returnTo && activation.publicOnboarding && publicStoreOwnerOnboardingEnabled(activation.companyId)) {
        if (await findSingleActiveStoreAccount(activation.companyId, authUserId)) {
          if (!(await setStoreSession(authUserId))) return redirectStore(returnBase, "store_login_unavailable");
          return NextResponse.redirect(new URL(proof.returnTo.replace("/pricing-document#", "/pricing-document?continueOrder=1#"), returnBase));
        }
        if (!(await setPublicStoreOwnerProfileProof({ authUserId, returnTo: proof.returnTo, token: proof.token,
          storePhone: kakaoUser.kakao_account?.phone_number, representativeName: kakaoUser.kakao_account?.profile?.nickname || kakaoUser.properties?.nickname,
          termsAcceptedAt: proof.termsAcceptedAt })))
          return redirectStore(returnBase, "store_activation_required");
        return NextResponse.redirect(new URL("/store/activate?profile=1", returnBase));
      }
      if (!proof.termsAcceptedAt || activation.profileRequired) return redirectStore(returnBase, "store_activation_required");
      const { failedNumbers, results } = await checkBusinessRegistrationStatusesWithHealth([activation.businessRegistrationNumber]);
      const status = results.get(activation.businessRegistrationNumber);
      if (failedNumbers.has(activation.businessRegistrationNumber) || status?.label !== "정상")
        return redirectStore(returnBase, "business_status_verification_required");
      const activated = await activateStoreOwner({ authUserId, businessRegistrationNumber: activation.businessRegistrationNumber,
        termsAcceptedAt: proof.termsAcceptedAt, token: proof.token, verificationRequestId: randomUUID(), verifiedAt: new Date().toISOString() });
      await finalizeStoreSignup({ companyId: activated.companyId, storeAccountId: activated.storeAccountId, route: "invite", token: proof.token });
      await assignSignupCatalog({ companyId: activated.companyId, storeAccountId: activated.storeAccountId });
      if (!(await setStoreSession(authUserId))) return redirectStore(returnBase, "store_login_unavailable");
      if (proof.returnTo) return NextResponse.redirect(new URL(proof.returnTo, returnBase));
      return redirectStoreScope(returnBase, activated.companyId, activated.storeAccountId);
    }

    if (storeInviteMode && storeInviteMatch) {
      const proof = await getStoreMemberInvitationProof({ consume: true });
      const invitation = proof ? await getPreparedStoreMemberInvitation(proof.token) : null;
      if (!proof || !invitation || invitation.companyId !== storeInviteMatch[1] || invitation.storeAccountId !== storeInviteMatch[2])
        return redirectStore(returnBase, "store_invitation_required");
      const kakaoPhone = normalizeOwnerMobile(kakaoUser.kakao_account?.phone_number);
      if (invitation.customerInvite && (!kakaoPhone || kakaoPhone !== invitation.expectedPhone))
        return redirectStore(returnBase, "store_invitation_phone_mismatch");
      const authUserId = await resolveOrCreateStoreKakaoUser({
        avatarUrl: kakaoUser.kakao_account?.profile?.profile_image_url || kakaoUser.properties?.profile_image,
        email: kakaoUser.kakao_account?.email, kakaoUserId: String(kakaoUser.id),
        name: kakaoUser.kakao_account?.profile?.nickname || kakaoUser.properties?.nickname,
        phoneNumber: kakaoUser.kakao_account?.phone_number
      });
      if (!authUserId) return redirectStore(returnBase, "store_invitation_required");
      await acceptStoreMemberInvitation({ authUserId, companyId: invitation.companyId,
        customerInvite: invitation.customerInvite, kakaoPhone: kakaoPhone || undefined,
        profileId: invitation.profileId, storeAccountId: invitation.storeAccountId, token: proof.token });
      if (!(await setStoreSession(authUserId))) return redirectStore(returnBase, "store_login_unavailable");
      return redirectStoreScope(returnBase, invitation.companyId, invitation.storeAccountId);
    }


    if (storePortalMode) {
      const existingAuthUserId = await resolveStoreAuthUserId(String(kakaoUser.id));
      const isMember = existingAuthUserId ? await hasAllowedStorePortalMembership(existingAuthUserId) : false;
      // CX-146: 카카오 번호 = 거래처 '점주 휴대폰'이면 확인 한 번으로 매장 연결(플래그 회사만). 실패해도 기존 로그인은 그대로.
      const portalPhoneRedirect = await phoneLinkRedirect(returnBase, kakaoUser, existingAuthUserId);
      if (portalPhoneRedirect) return portalPhoneRedirect;
      // 직접 가입(STORE_DIRECT_SIGNUP_ENABLED, 기본 OFF): 아직 구성원이 아닌 카카오 사용자도 로그인시켜 /store에서 매장 정보를 입력하게 한다.
      // 세션만으로는 어떤 유통사 자료도 열리지 않는다(모든 조회가 구성원 확인을 따로 한다).
      const authUserId = isMember ? existingAuthUserId : storeDirectSignupEnabled()
        ? existingAuthUserId ?? await resolveOrCreateStoreKakaoUser({
          avatarUrl: kakaoUser.kakao_account?.profile?.profile_image_url || kakaoUser.properties?.profile_image,
          email: kakaoUser.kakao_account?.email, kakaoUserId: String(kakaoUser.id),
          name: kakaoUser.kakao_account?.profile?.nickname || kakaoUser.properties?.nickname,
          phoneNumber: kakaoUser.kakao_account?.phone_number
        })
        : null;
      if (!authUserId || !(await setStoreSession(authUserId)))
        return redirectStore(returnBase, "store_membership_required");
      return NextResponse.redirect(new URL("/store", returnBase));
    }

    if (storeMode && storeMatch) {
      const authUserId = await resolveStoreAuthUserId(String(kakaoUser.id));
      const companyId = storeMatch[1], storeAccountId = storeMatch[2];
      if (!authUserId || !(await getStoreCostMemberAccess({ authUserId, companyId, storeAccountId })) || !(await setStoreSession(authUserId)))
        return redirectStore(returnBase, "store_membership_required");
      return redirectStoreScope(returnBase, companyId, storeAccountId);
    }

    if (linkMode) {
      const session = await getCustomerSession();
      if (!session?.userId) return NextResponse.redirect(new URL("/dashboard/login", returnBase));
      const linked = await linkKakaoToAppUser(session.userId, String(kakaoUser.id));
      return NextResponse.redirect(new URL(`/dashboard/settings/account?kakao=${linked}#my-account`, returnBase));
    }

    const kakaoProfile = {
      avatarUrl: kakaoUser.kakao_account?.profile?.profile_image_url || kakaoUser.properties?.profile_image,
      email: kakaoUser.kakao_account?.email,
      kakaoUserId: String(kakaoUser.id),
      name: kakaoUser.kakao_account?.profile?.nickname || kakaoUser.properties?.nickname,
      phoneNumber: kakaoUser.kakao_account?.phone_number
    };

    const result = inviteCode
      ? await acceptStaffKakaoInvitation({
          ...kakaoProfile,
          inviteCode,
          phoneLastFourVerified: await consumeInvitePhoneProof(inviteCode)
        })
      : await createPersonalKakaoWorkspace(kakaoProfile);

    // 2026-09-07 버그 수정: inviteCode 유무만으로 role/workspaceType/이동 경로를 정했었는데,
    // 개인 워크스페이스 자동생성 제거(2026-09-07 이전 변경) 이후로는 inviteCode 없는 로그인도
    // 대부분 "이미 회사에 소속된 직원/오너가 다시 로그인"하는 경우입니다. 그런데 이 값들을
    // inviteCode 기준으로 고정해버려서, 초대 코드 없이 카카오 버튼으로 재로그인하는 직원이
    // 오너처럼 취급되어 대시보드(PC용)로 보내지는 문제가 있었습니다. 실제 역할(result.workspaceRole)
    // 기준으로 판단해야 재로그인 직원도 모바일 코스 화면으로 정확히 이동합니다.
    const normalizedRole = normalizeWorkspaceRole(result.workspaceRole);
    const isOwner = normalizedRole === "owner";

    await setCustomerSession({
      appRole: "customer_user",
      companyId: result.companyId,
      companyName: result.companyName,
      email: result.email,
      name: result.name,
      role: isOwner ? "owner" : "member",
      userId: result.userId,
      workspaceRole: normalizedRole,
      workspaceType: result.workspaceType,
      assignedManagerName: result.assignedManagerName,
      assignedVehicle: result.assignedVehicle,
      invitedEmployeeName: result.invitedEmployeeName
    }, { remember: true });

    // 12/28 대표: 한 카카오 계정이 여러 회사(제이에스리테일·중앙식자재 등)에 속하면 로그인 뒤 회사 선택으로.
    // 초대 수락 직후는 그 회사로 바로 간다.
    if (!inviteCode) {
      const workspaces = await Promise.resolve().then(() => getCustomerWorkspaces({ email: result.email, userId: result.userId })).catch(() => []);
      if (workspaces.length > 1) return NextResponse.redirect(new URL("/workspaces", returnBase));
    }
    return NextResponse.redirect(new URL(isOwner ? "/dashboard" : "/mobile/today", returnBase));
  } catch (error) {
    console.error("Kakao staff callback failed:", error);
    const message = error instanceof Error ? error.message : "kakao_callback_failed";
    return storeFlow ? redirectStore(returnBase, "kakao_callback_failed") : redirectJoin(returnBase, inviteCode, message);
  }
}

function redirectStore(baseUrl: string, error: string) {
  return NextResponse.redirect(new URL(`/store?error=${encodeURIComponent(error)}`, baseUrl));
}

function redirectStoreScope(baseUrl: string, companyId: string, storeAccountId: string) {
  const url = new URL("/store", baseUrl);
  url.searchParams.set("companyId", companyId);
  url.searchParams.set("storeAccountId", storeAccountId);
  return NextResponse.redirect(url);
}

async function exchangeKakaoCode(code: string, redirectUri?: string): Promise<KakaoTokenResponse> {
  const clientId = process.env.KAKAO_CLIENT_ID;
  if (!clientId || !redirectUri) return { error: "missing_kakao_env" };

  const params = new URLSearchParams({
    client_id: clientId,
    code,
    grant_type: "authorization_code",
    redirect_uri: redirectUri
  });

  if (process.env.KAKAO_CLIENT_SECRET) {
    params.set("client_secret", process.env.KAKAO_CLIENT_SECRET);
  }

  const response = await fetch("https://kauth.kakao.com/oauth/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded;charset=utf-8"
    },
    body: params.toString()
  });

  return response.json();
}

async function getKakaoUser(accessToken: string): Promise<KakaoUserResponse> {
  const response = await fetch("https://kapi.kakao.com/v2/user/me", {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/x-www-form-urlencoded;charset=utf-8"
    }
  });

  if (!response.ok) return {};
  return response.json();
}

function redirectJoin(baseUrl: string, inviteCode: string, error: string) {
  const params = new URLSearchParams();
  if (inviteCode) params.set("invite", inviteCode);
  params.set("error", error);
  return NextResponse.redirect(new URL(`/mobile/join?${params.toString()}`, baseUrl));
}
