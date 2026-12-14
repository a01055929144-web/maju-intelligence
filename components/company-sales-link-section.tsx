import { headers } from "next/headers";
import QRCode from "qrcode";
import { CompanySalesLinkCard } from "@/components/company-sales-link-card";
import { companySalesLinkPath, readCompanySalesSlug, salesLinkBase, signupReviewReady } from "@/lib/pricing/company-sales-link";
import { latestSalesFlyerUrl } from "@/lib/company-documents";
import { companyLinkOverview } from "@/lib/pricing/company-links";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { publicDocumentSignupEnabled } from "@/lib/pricing/public-document-order-feature";
import { getStorePublicBaseUrl } from "@/lib/store/07-store-owner-provisioning";

export async function CompanySalesLinkSection({ companyId, previewCompanyId }: { companyId: string; previewCompanyId?: string }) {
  const request = await headers();
  const base = getStorePublicBaseUrl() ?? `${request.get("x-forwarded-proto") || "https"}://${request.get("host")}`;
  const [path, slug, flyerUrl, overview] = await Promise.all([companySalesLinkPath(companyId), readCompanySalesSlug(companyId),
    isFeatureEnabled("COMPANY_DOCUMENTS", companyId) ? latestSalesFlyerUrl(companyId).catch(() => "") : Promise.resolve(""),
    companyLinkOverview(companyId).catch(() => null)]);
  const linkBase = salesLinkBase(base);
  const url = `${linkBase}${path}`;
  const blocked = !(await signupReviewReady(companyId)) ? "가입 승인 대기 설정(DB) 전이라 링크를 열지 않습니다. 관리자에게 문의해 주세요."
    : !publicDocumentSignupEnabled(companyId) ? "매장 가입 받기가 꺼져 있어 링크에서 가입할 수 없습니다. 관리자에게 문의해 주세요." : null;
  return <CompanySalesLinkCard blocked={blocked} qr={await QRCode.toDataURL(url, { errorCorrectionLevel: "M", margin: 4, width: 512 })}
    base={linkBase} companyId={companyId} flyerUrl={flyerUrl} slug={slug ?? ""} previewCompanyId={previewCompanyId}
    sheetPicker={overview ? { documents: overview.documents, defaultDocumentId: overview.defaultDocumentId, defaultPinned: overview.defaultPinned } : undefined}
    reviewHref={previewCompanyId ? `/partners/new-stores?companyId=${encodeURIComponent(previewCompanyId)}` : "/partners/new-stores"} url={url} />;
}
