import { redirect } from "next/navigation";
import { areHoldModulesEnabled } from "@/lib/feature-modules";
import { getCustomerSession } from "@/lib/auth";
import { getCompanySettings } from "@/lib/store";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { priceSheetsEnabled } from "@/lib/pricing/feature";
import { storeOrderingEnabled } from "@/lib/pricing/store-order-feature";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { CompanyProfileForm } from "@/components/company-profile-form";
import { StoreOrderSettingsWorkspace } from "@/components/store-order-settings-workspace";
import { CompanySettingsForm } from "../settings-form";
import { SettingsShell } from "../settings-shell";
import { PaymentTermsCard } from "@/components/settings/payment-terms-card";
import { CompanyDocumentsCard } from "@/components/settings/company-documents-card";
import { IndustryBasketSettings } from "@/components/industry-basket-settings";
import { industryBasketsEnabled } from "@/lib/pricing/industry-basket-feature";

/**
 * 11/3: 회사 정보 한 곳에서 기본·품목·배송·주문·결제·상담·서류를 입력합니다.
 * 예전 '회사 기준정보'(회사명·출발지)는 기본 탭, 배송 알림 문구·영업 지역은 배송 탭, 주문 설정은 주문 탭으로 옮겼습니다.
 * 문자 발신 정보는 설정 > 문자 발송 탭.
 */
export default async function CompanyInformationSettingsPage({ searchParams }: { searchParams?: Promise<{ tab?: string }> }) {
  const session = await getCustomerSession();
  if (!session) redirect("/dashboard/login");
  const showHoldModules = areHoldModulesEnabled(session.companyId);
  const [company, params] = await Promise.all([
    getCompanySettings(session.companyId, session.companyName),
    searchParams
  ]);
  const orderEnabled = priceSheetsEnabled() && storeOrderingEnabled() && isFeatureEnabled("PRICING", session.companyId) && isFeatureEnabled("STORE_ORDERING", session.companyId) && canManagePriceSheets(session);
  return (
    <SettingsShell activePath="/dashboard/settings/company" session={session} showHoldModules={showHoldModules} subtitle="영업·주문·배송에 쓰이는 회사 정보를 한 곳에서 관리합니다." title="회사 설정">
      <CompanyProfileForm
        initialTab={params?.tab || "basic"}
        orderContent={orderEnabled ? <StoreOrderSettingsWorkspace companyId={session.companyId} /> : undefined}
        slots={{
          ...(isFeatureEnabled("COMPANY_DOCUMENTS", session.companyId) ? { basic: <CompanyDocumentsCard companyId={session.companyId} /> } : {}),
          delivery: <CompanySettingsForm hideAside initial={company} sections={["deliveryTemplates"]} showHoldModules={showHoldModules} />,
          ...(isFeatureEnabled("NEW_STORE_REVIEW_V2", session.companyId) ? { payment: <PaymentTermsCard companyId={session.companyId} /> } : {}),
          ...(industryBasketsEnabled(session.companyId) ? { products: <IndustryBasketSettings /> } : {})
        }}
      />
    </SettingsShell>
  );
}
