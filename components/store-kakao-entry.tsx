"use client";

import { ListRowButton } from "@/components/ui/list-row-button";
import { useEffect, useRef, useState } from "react";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { SearchInput } from "./ui/search-input";

export type StoreKakaoLogin = { enabled: boolean; companyId?: string; storeAccountId?: string; errorCode?: string; message?: string };

const RETRYABLE = ["store_login_expired", "missing_kakao_code", "kakao_token_failed", "kakao_user_failed", "kakao_callback_failed"];

function loginError(code: string) {
  if (code === "store_login_unavailable") return "매장 로그인은 아직 준비 중입니다. 담당자에게 이용 가능 여부를 확인해 주세요.";
  if (code === "store_membership_required") return "아직 이 카카오 계정으로 가입된 매장이 없습니다. 거래처에서 받은 단가표·영업 링크(QR)를 열어 '카카오로 시작'으로 가입해 주세요. 직원이라면 점주에게 초대 링크를 요청해 주세요.";
  if (code === "store_activation_required") return "점주 개통 링크가 없거나 만료되었습니다. 받은 개통 링크를 다시 열거나 담당자에게 새 링크를 요청해 주세요.";
  if (code === "store_activation_phone_mismatch") return "카카오 계정의 휴대폰이 등록된 점주 번호와 다릅니다. 고객사 담당자에게 번호를 확인해 주세요.";
  if (code === "store_invitation_phone_mismatch") return "카카오 계정의 휴대폰이 등록된 직원 번호와 다릅니다. 고객사 담당자에게 번호를 확인해 주세요.";
  if (code === "store_login_expired") return "로그인 확인 시간이 지났거나 다른 앱·브라우저에서 돌아왔습니다. 처음 연 화면(받은 주소)에서 '카카오톡으로 로그인'을 다시 눌러 주세요.";
  if (code === "store_invitation_required") return "직원 초대 링크가 없거나 만료되었습니다. 점주에게 새 초대 링크를 요청해 주세요.";
  if (code === "business_status_verification_required") return "사업자 상태를 확인하지 못했습니다. 담당자에게 확인 후 다시 시도해 주세요.";
  return "카카오 로그인을 완료하지 못했습니다. 받은 매장 전용 주소에서 다시 시도해 주세요.";
}

export function StoreKakaoLoginPanel({ access, compact = false, newWindow = false }: { access: StoreKakaoLogin; compact?: boolean; newWindow?: boolean }) {
  const scoped = Boolean(access.companyId && access.storeAccountId);
  if (compact) return <Card className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3 p-3">
    <div className="min-w-0 flex-1"><CardTitle>주문하려면 매장 로그인</CardTitle>
      <p className="text-sm text-slate-600" role={access.errorCode ? "alert" : "status"}>{access.errorCode ? loginError(access.errorCode) : access.message || (!access.enabled ? "매장 로그인 준비 후 이용해 주세요." : !scoped ? "회사·매장이 지정된 전용 주소가 필요합니다." : newWindow ? "새 탭 로그인 후 이 화면에서 상태를 다시 확인해 주세요." : "카카오로 로그인해 주세요.")}</p></div>
    {access.enabled && scoped ? <form action="/api/auth/kakao/start" method="get" target={newWindow ? "_blank" : undefined} rel={newWindow ? "noopener noreferrer" : undefined}>
      <input type="hidden" name="store" value="1" /><input type="hidden" name="companyId" value={access.companyId} /><input type="hidden" name="storeAccountId" value={access.storeAccountId} />
      <Button size="lg" type="submit" variant="kakao">카카오톡으로 로그인하기</Button>
    </form> : <Button disabled size="lg" variant="kakao">카카오톡으로 로그인하기</Button>}
  </Card>;
  return <Card>
    <CardHeader><CardTitle>매장 카카오 로그인</CardTitle></CardHeader>
    <CardContent className="space-y-3">
      {access.errorCode && <p role="alert">{loginError(access.errorCode)}</p>}
      <p className="text-sm">점주·매장 구성원은 받은 전용 주소에서 카카오로 로그인해 주세요. 주문은 기존 주문 링크에서 이용할 수 있습니다.</p>
      {access.message ? <p role="status">{access.message}</p> : !access.enabled ? <p role="status">매장 로그인은 아직 준비 중입니다. 담당자의 안내 후 이용해 주세요.</p> :
        !scoped && !(access.errorCode && RETRYABLE.includes(access.errorCode)) ? <p role="status">회사·매장이 지정된 전용 주소가 필요합니다. 받은 주소를 다시 열어 주세요.</p> : null}
      {newWindow && <p className="text-sm">새 탭에서 로그인한 뒤 이 주문 탭으로 돌아와 로그인 상태를 다시 확인해 주세요.</p>}
      {access.enabled && scoped ? <form action="/api/auth/kakao/start" method="get" target={newWindow ? "_blank" : undefined} rel={newWindow ? "noopener noreferrer" : undefined}>
        <input type="hidden" name="store" value="1" />
        <input type="hidden" name="companyId" value={access.companyId} />
        <input type="hidden" name="storeAccountId" value={access.storeAccountId} />
        <Button size="lg" type="submit" variant="kakao">카카오톡으로 로그인하기</Button>
      </form> : access.enabled && access.errorCode && RETRYABLE.includes(access.errorCode) ? <form action="/api/auth/kakao/start" method="get">
        {/* 일시 오류(시간 초과·카카오 응답 실패)는 막힌 버튼 대신 매장 로그인을 다시 시도하게 한다. 권한 없음은 그대로 막는다. */}
        <input type="hidden" name="storePortal" value="1" />
        <Button size="lg" type="submit" variant="kakao">카카오톡으로 다시 로그인</Button>
      </form> : <Button disabled size="lg" variant="kakao">카카오톡으로 로그인하기</Button>}
    </CardContent>
  </Card>;
}

type InitialStoreProfile = { address?: string; phone?: string; representativeName?: string; storeName?: string };
const PROFILE_DRAFT_KEY = "maju_store_owner_profile_draft";

export function StoreOwnerActivationPanel({ enabled, preopeningEnabled = false, profileStep = false, initialProfile = {}, testMode = false }: { enabled: boolean; preopeningEnabled?: boolean; profileStep?: boolean; initialProfile?: InitialStoreProfile; testMode?: boolean }) {
  const token = useRef("");
  const publicFlow = useRef(false);
  const [ready, setReady] = useState(profileStep);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [addressResults, setAddressResults] = useState<Array<{ address: string; postalCode?: string }>>([]);
  const [addressSearchMessage, setAddressSearchMessage] = useState("");
  const [addressSearching, setAddressSearching] = useState(false);
  const [addressSelected, setAddressSelected] = useState(testMode || Boolean(initialProfile.address));
  const [profile, setProfile] = useState(testMode
    ? { address: "시험 배송지", addressDetail: "시험 상세주소", businessRegistrationNumber: "", phone: "0".repeat(11), representativeName: "시험 담당자", storeName: "시험 전용 매장" }
    : { address: initialProfile.address || "", addressDetail: "", businessRegistrationNumber: "", phone: initialProfile.phone || "", representativeName: initialProfile.representativeName || "", storeName: initialProfile.storeName || "" });
  useEffect(() => {
    if (token.current) return;
    if (profileStep) { publicFlow.current = true; setReady(true); return; }
    const value = window.location.hash.slice(1);
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    if (/^[A-Za-z0-9_-]{43}$/.test(value) || /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) {
      token.current = value; publicFlow.current = value.includes("."); setReady(true);
    }
    else setError("개통 링크를 확인할 수 없습니다. 담당자에게 받은 전체 링크를 다시 열어 주세요.");
  }, [profileStep]);
  useEffect(() => {
    if (!profileStep || testMode) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(PROFILE_DRAFT_KEY) || "null") as Partial<typeof profile> | null;
      if (saved) { setProfile(current => ({ ...current, ...saved })); setAddressSelected(Boolean(saved.address)); }
    } catch { sessionStorage.removeItem(PROFILE_DRAFT_KEY); }
  }, [profileStep, testMode]);
  useEffect(() => {
    if (!profileStep || testMode) return;
    sessionStorage.setItem(PROFILE_DRAFT_KEY, JSON.stringify(profile));
  }, [profile, profileStep, testMode]);
  useEffect(() => {
    const reopen = () => { if (window.location.hash) window.location.reload(); };
    window.addEventListener("hashchange", reopen);
    return () => window.removeEventListener("hashchange", reopen);
  }, []);
  async function searchAddress() {
    if (profile.address.trim().length < 2) { setAddressSearchMessage("주소를 2글자 이상 입력해 주세요."); return; }
    setAddressSearching(true); setAddressSearchMessage(""); setAddressResults([]);
    try {
      const response = await fetch(`/api/address-search?query=${encodeURIComponent(profile.address.trim())}`, { cache: "no-store" });
      const result = await response.json() as { message?: string; results?: Array<{ address: string; postalCode?: string }> };
      setAddressResults(response.ok && Array.isArray(result.results) ? result.results : []);
      setAddressSearchMessage(response.ok ? result.results?.length ? "정확한 주소를 선택해 주세요." : "검색 결과가 없습니다. 도로명이나 지번을 확인해 주세요." : result.message || "주소 검색에 실패했습니다.");
    } catch { setAddressSearchMessage("주소 검색에 실패했습니다. 다시 시도해 주세요."); }
    finally { setAddressSearching(false); }
  }
  async function start() {
    if (!enabled || !ready || busy || (!profileStep && (!accepted || !token.current))) return;
    const businessNumberLength = profile.businessRegistrationNumber.replace(/\D/g, "").length;
    if (profileStep && (!profile.storeName.trim() ||
      (!testMode && businessNumberLength !== 10 && !(preopeningEnabled && businessNumberLength === 0)) ||
      !addressSelected || profile.phone.replace(/\D/g, "").length < 9)) {
      setError(preopeningEnabled ? "매장명, 연락처와 검색한 주소를 확인해 주세요. 사업자번호가 있다면 10자리를 입력하세요." :
        "매장명, 사업자등록번호 10자리, 연락처와 검색한 주소를 모두 확인해 주세요."); return;
    }
    setBusy(true); setError("");
    try {
      const body = profileStep
        ? { store: profile }
        : publicFlow.current ? { onboardingIntent: token.current, termsAccepted: true }
        : { token: token.current, termsAccepted: true };
      const response = await fetch("/api/store/accounts/activate", { method: "POST", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) {
        if (profileStep && (response.status === 409 || response.status === 422)) {
          const failure = await response.json().catch(() => null) as { code?: string } | null;
          if (response.status === 409 && failure?.code === "profile_retry_mismatch") throw new Error("처음 제출한 매장 정보와 다릅니다. 처음 제출한 정보로 다시 시도하거나 원래 공개 문서에서 가입을 다시 시작해 주세요.");
          if (response.status === 409 && failure?.code === "customer_match_needs_review") throw new Error("기존 매장 연결을 확인해야 개통할 수 있습니다. 문서를 보낸 회사에 매장 연결 확인을 요청해 주세요.");
          if (response.status === 422 && failure?.code === "preopening_unavailable") throw new Error("사업자번호 없는 개업 준비 매장 가입은 아직 준비 중입니다. 담당자에게 문의해 주세요.");
        }
        throw new Error(response.status === 410 ? "개통 링크가 만료되었거나 사용되었습니다. 담당자에게 새 링크를 요청해 주세요." :
          response.status === 404 ? "점주 개통은 아직 준비 중입니다. 담당자에게 확인해 주세요." :
            response.status === 400 ? "개통 링크와 약관 동의를 확인한 뒤 다시 시도해 주세요." :
              response.status === 422 ? "사업자 상태를 확인하지 못했습니다. 사업자번호와 연결 상태를 확인한 뒤 이 화면에서 다시 시도해 주세요." :
              response.status === 401 || response.status === 403 ? "개통 권한을 확인할 수 없습니다. 담당자에게 받은 링크를 확인해 주세요." : "개통 요청을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.");
      }
      const result = await response.json() as { loginUrl?: string; redirectTo?: string };
      if (profileStep) {
        if (!result.redirectTo?.startsWith("/pricing-document#") || result.redirectTo.startsWith("//"))
          throw new Error("복귀 주소를 확인하지 못했습니다. 주문 문서를 다시 열어 주세요.");
        sessionStorage.removeItem(PROFILE_DRAFT_KEY);
        window.location.assign(result.redirectTo.replace("/pricing-document#", "/pricing-document?continueOrder=1#")); return;
      }
      if (!result.loginUrl) throw new Error("로그인 주소를 확인하지 못했습니다. 다시 시도해 주세요.");
      const url = new URL(result.loginUrl, window.location.origin);
      const allowed = ["store", "companyId", "storeAccountId", "activation"];
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (url.origin !== window.location.origin || url.pathname !== "/api/auth/kakao/start" || url.hash ||
        Array.from(url.searchParams.keys()).length !== 4 || Array.from(url.searchParams.keys()).some(key => !allowed.includes(key)) || url.searchParams.get("store") !== "1" ||
        url.searchParams.get("activation") !== "1" || !uuid.test(url.searchParams.get("companyId") || "") ||
        !uuid.test(url.searchParams.get("storeAccountId") || "")) throw new Error("로그인 주소를 확인하지 못했습니다. 담당자에게 다시 문의해 주세요.");
      token.current = "";
      window.location.assign(url.pathname + url.search);
    } catch (error) {
      setError(error instanceof TypeError ? "개통 요청을 확인하지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요." :
        error instanceof Error ? error.message : "개통 요청을 확인하지 못했습니다. 다시 시도해 주세요.");
      setBusy(false);
    }
  }
  return <Card>
    <CardHeader><CardTitle>사장님 매장 가입</CardTitle><p className="text-sm font-medium">{profileStep ? "2/2 매장 정보" : "1/2 카카오로 시작"}</p><p className="text-sm">{profileStep ? "매장 정보 네 가지만 확인하면 받은 단가로 바로 주문할 수 있습니다." : "카카오로 1분이면 가입하고, 받은 단가표 가격 그대로 주문할 수 있습니다."}</p></CardHeader>
    <CardContent className="min-w-0 space-y-4">
      {!enabled && <p role="status">가입을 아직 받지 않고 있습니다. 단가표에 있는 전화로 문의해 주세요.</p>}
      {error && <p role="alert">{error}</p>}
      {!profileStep && error && !ready ? <p className="text-sm">이미 가입하셨다면 <a className="maju-button-secondary ml-1 inline-flex min-h-[44px] items-center justify-center" href="/store">매장 로그인</a></p> : null}
      {profileStep && ready && <fieldset className="min-w-0 space-y-3" disabled={!enabled || busy}>
        <legend className="font-medium">매장 정보</legend>
        {testMode ? <p className="text-sm">시험 매장 정보가 채워져 있습니다. 사업자번호는 서버에 지정된 시험번호를 사용합니다. 실제 개인정보를 입력하지 마세요.</p> : null}
        <p className="text-sm">카카오 계정 인증을 마쳤습니다. 동의한 이름·연락처와 문서를 받은 매장 상호·주소는 미리 채웁니다. 필수 네 항목만 확인하면 됩니다.</p>
        {([["storeName", "매장명"], ["representativeName", "사업자 대표자명"], ["businessRegistrationNumber", preopeningEnabled ? "사업자등록번호 (없으면 비워두세요)" : "사업자등록번호"],
          ["phone", "매장 연락처"]] as const).map(([key, label]) => testMode && key === "businessRegistrationNumber" ? null : <label className="block text-sm" key={key}>{label}
            <input className="mt-1 min-h-[44px] w-full rounded-md border px-3" value={profile[key]} autoComplete={key === "phone" ? "tel" : "organization"}
              inputMode={key === "phone" || key === "businessRegistrationNumber" ? "numeric" : "text"}
              onChange={event => setProfile(current => ({ ...current, [key]: event.target.value }))} /></label>)}
        <div className="text-sm"><label htmlFor="store-address-search">매장 주소</label>
          <div className="mt-1 flex gap-2"><SearchInput className="min-w-0 flex-1 max-sm:!h-11" inputProps={{ id: "store-address-search", onKeyDown: event => { if (event.key === "Enter") { event.preventDefault(); void searchAddress(); } } }} value={profile.address} onChange={value => { setProfile(current => ({ ...current, address: value })); setAddressSelected(false); setAddressResults([]); setAddressSearchMessage(""); }} placeholder="도로명 또는 지번 검색" />
            <Button className="min-h-[44px]" disabled={addressSearching} onClick={() => void searchAddress()} type="button">{addressSearching ? "검색 중" : "주소 검색"}</Button></div>
          {addressSearchMessage ? <p role="status">{addressSearchMessage}</p> : null}
          {addressResults.length ? <div className="max-h-48 overflow-y-auto rounded-md border">{addressResults.map((result, index) => <ListRowButton className="block rounded-none border-b" key={`${result.address}-${index}`} onClick={() => { setProfile(current => ({ ...current, address: result.address })); setAddressSelected(true); setAddressResults([]); setAddressSearchMessage("카카오 주소를 선택했습니다."); }} type="button">{result.address}{result.postalCode ? ` (${result.postalCode})` : ""}</ListRowButton>)}</div> : null}
        </div>
        <label className="block text-sm">상세주소 (선택)<input className="mt-1 min-h-[44px] w-full rounded-md border px-3" maxLength={100} value={profile.addressDetail} onChange={event => setProfile(current => ({ ...current, addressDetail: event.target.value }))} placeholder="건물명·층·호수" /></label>
        {!addressSelected ? <p className="text-sm">검색 결과에서 매장 주소를 선택해 주세요.</p> : null}</fieldset>}
      {!profileStep && <><p className="text-sm"><a className="underline" href="/legal/terms" target="_blank" rel="noreferrer noopener">이용약관</a>과 <a className="underline" href="/legal/privacy" target="_blank" rel="noreferrer noopener">개인정보처리방침</a>을 확인해 주세요.</p>
        <label className="flex min-h-[44px] items-center gap-2"><input type="checkbox" checked={accepted} disabled={!enabled || !ready || busy}
          onChange={event => setAccepted(event.target.checked)} />이용약관과 개인정보처리방침을 확인하고 동의합니다.</label></>}
      <Button className="min-h-[44px]" disabled={!enabled || !ready || (!profileStep && !accepted) || busy} onClick={() => void start()}>
        {busy ? "개통 요청 확인 중" : profileStep ? "매장 등록 완료" : publicFlow.current ? "카카오로 시작 (1분)" : "동의하고 카카오로 시작"}</Button>
      {profileStep ? <p className="text-sm">완료하면 원래 단가표로 돌아갑니다. 고객사가 확인하면 전체 상품 가격과 단가 추이가 열립니다. 보통 하루 안에 확인됩니다.</p> : null}
      <p className="text-sm">개통·접근 권한과 사업자 상태는 인증 후 다시 확인합니다. 원가 기능은 별도 이용 안내 후 열립니다.</p>
    </CardContent>
  </Card>;
}
