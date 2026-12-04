import { redirect } from "next/navigation";
import { MyAccountLoginCard } from "@/components/my-account-login-card";
import { areHoldModulesEnabled } from "@/lib/feature-modules";
import { getCustomerSession } from "@/lib/auth";
import { getAppUserLoginMethods } from "@/lib/store/07-account-login";
import { SettingsShell } from "../settings-shell";

export default async function AccountSettingsPage({ searchParams }: { searchParams?: Promise<{ kakao?: string }> }) {
  const session = await getCustomerSession();
  if (!session) redirect("/dashboard/login");
  const [loginMethods, params] = await Promise.all([
    session.userId ? getAppUserLoginMethods(session.userId) : null,
    searchParams
  ]);
  return (
    <SettingsShell activePath="/dashboard/settings/account" session={session} showHoldModules={areHoldModulesEnabled(session.companyId)} subtitle="내 로그인 아이디와 카카오 연결 상태를 확인합니다." title="내 계정">
      {loginMethods ? <MyAccountLoginCard kakao={loginMethods.kakao} loginId={loginMethods.loginId} status={params?.kakao} /> : <p className="maju-section-card p-4 text-sm text-slate-600">이 계정의 로그인 방법을 확인할 수 없습니다. MAJU 관리자에게 문의하세요.</p>}
    </SettingsShell>
  );
}
