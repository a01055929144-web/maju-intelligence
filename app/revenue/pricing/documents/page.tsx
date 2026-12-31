import { customerSidebar } from "@/lib/customer-sidebar";
import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import {
  getAdminSession,
  getCustomerSession,
  resolvePageCompanyId,
} from "@/lib/auth";
import { storeOrderingEnabled } from "@/lib/pricing/store-order-feature";
import { priceSheetsEnabled } from "@/lib/pricing/feature";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { PricingDocumentsWorkspace } from "@/components/pricing-documents-workspace";
import { PricingTabs } from "@/components/pricing-tabs";
import { CustomerAppShell } from "@/components/customer-app-shell";
import { resolveDocumentEntry } from "@/application/pricing/document-entry";
import { findDocumentEntryLead } from "@/lib/pricing/document-entry";
import { documentSharingEnabled } from "@/lib/pricing/document-share-feature";
import { publicDocumentOrderEntryEnabled } from "@/lib/pricing/public-document-order-feature";
import { documentExtensionEnabled } from "@/lib/pricing/document-extension-feature";
import { documentVatEnabled } from "@/lib/pricing/document-vat-feature";
import { documentFooterFormattingEnabled } from "@/lib/pricing/document-footer-format";
import { documentOfflineFlyerEnabled } from "@/lib/pricing/document-offline-flyer-feature";
import { companySalesLinkUrl } from "@/lib/pricing/company-sales-link";
import { getStorePublicBaseUrl } from "@/lib/store/07-store-owner-provisioning";

export const dynamic = "force-dynamic";
export default async function DocumentsPage({
  searchParams,
}: {
  searchParams?: Promise<{ companyId?: string; start?: string | string[]; leadId?: string | string[] }>;
}) {
  if (!priceSheetsEnabled()) notFound();
  const customer = await getCustomerSession(),
    admin = await getAdminSession();
  if (!customer && !admin) redirect("/dashboard/login");
  const query = await searchParams;
  const companyId = resolvePageCompanyId(
    customer,
    admin,
    query?.companyId,
  );
  const legacyAllowed = !customer || canManagePriceSheets(customer) || customer.workspaceRole === "sales";
  if (
    !companyId ||
    !isFeatureEnabled("PRICING", companyId) ||
    (customer && !gateByPermission(customer, "quotes_prices", legacyAllowed, process.env.ROLE_PERMISSIONS_ENABLED === "true"))
  )
    notFound();
  const preview = Boolean(admin && !customer);
  const manager = !customer || canManagePriceSheets(customer);
  const entry = await resolveDocumentEntry({ companyId, manager, preview }, query || {}, findDocumentEntryLead);
  if (!entry) notFound();
  const request = await headers();
  const salesLinkUrl = entry.leadContext ? undefined
    : await companySalesLinkUrl(companyId, getStorePublicBaseUrl() ?? `${request.get("x-forwarded-proto") || "https"}://${request.get("host")}`);
  return (
    <CustomerAppShell initialSidebar={customerSidebar(customer)} headerNav={<PricingTabs active="documents" previewCompanyId={preview ? companyId : undefined} showCatalog={manager} showStorePrices={false} />} active="revenue" companyName={customer?.companyName || "선택 고객사"} mode={preview ? "admin-preview" : "customer"} previewCompanyId={preview ? companyId : undefined} title="견적서·단가표" userName={customer?.name || admin?.name} workspaceRole={customer?.workspaceRole}>
    <main className="w-full lg:p-4">
      <Suspense fallback={null}>
        <PricingDocumentsWorkspace
          key={`${companyId}:${entry.leadContext?.id || ""}:${entry.initialStartKind || ""}`}
          companyId={companyId}
          extensionEnabled={documentExtensionEnabled(companyId)}
          footerFormattingEnabled={documentFooterFormattingEnabled(companyId)}
          offlineFlyerEnabled={documentOfflineFlyerEnabled(companyId)}
          initialStartKind={entry.initialStartKind}
          leadContext={entry.leadContext}
          sharingEnabled={documentSharingEnabled(companyId)}
          publicSharingAvailable={publicDocumentOrderEntryEnabled(companyId)}
          salesLinkUrl={salesLinkUrl}
          storeLinksEnabled={storeOrderingEnabled() && isFeatureEnabled("STORE_ORDERING", companyId)}
          manager={manager}
          promotionAudienceEnabled={isFeatureEnabled("PROMOTION_AUDIENCE", companyId)}
          vatEnabled={documentVatEnabled(companyId)}
        />
      </Suspense>
    </main>
    </CustomerAppShell>
  );
}
