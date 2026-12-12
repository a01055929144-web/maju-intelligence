import { redirect } from "next/navigation";
import { OrderLiveAlertSettings } from "@/components/order-live-alert-settings";
import { getCustomerSession } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { areHoldModulesEnabled } from "@/lib/feature-modules";
import { SettingsShell } from "../settings-shell";

export default async function MajuUsageSettingsPage() {
  const session = await getCustomerSession();
  if (!session) redirect("/dashboard/login");
  const scope = `${session.companyId}:${session.userId || session.email || "legacy"}`;
  return <SettingsShell activePath="/dashboard/settings/maju" session={session} showHoldModules={areHoldModulesEnabled(session.companyId)} subtitle="현재 브라우저에서 MAJU를 사용할 때의 알림 방식을 정합니다." title="MAJU 사용 설정">
    <OrderLiveAlertSettings enabled={isFeatureEnabled("ORDER_LIVE_UPDATES", session.companyId)} scope={scope} />
  </SettingsShell>;
}
