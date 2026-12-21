import { redirect } from "next/navigation";
import { OrderLiveAlertSettings } from "@/components/order-live-alert-settings";
import { getCustomerSession } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { areHoldModulesEnabled } from "@/lib/feature-modules";
import { SettingsShell } from "../settings-shell";
import { OrderPrintDefaultsSettings } from "@/components/order-print-defaults-settings";

export default async function MajuUsageSettingsPage() {
  const session = await getCustomerSession();
  if (!session) redirect("/dashboard/login");
  const accountId = session.userId || session.email || "legacy";
  const scope = `${session.companyId}:${accountId}`;
  return <SettingsShell activePath="/dashboard/settings/maju" session={session} showHoldModules={areHoldModulesEnabled(session.companyId)} subtitle="현재 브라우저에서 MAJU를 사용할 때의 주문 알림과 주문서 인쇄 방식을 정합니다." title="MAJU 사용 설정">
    <OrderLiveAlertSettings enabled={isFeatureEnabled("ORDER_LIVE_UPDATES", session.companyId)} scope={scope} />
    <OrderPrintDefaultsSettings accountId={accountId} companyId={session.companyId} />
  </SettingsShell>;
}
