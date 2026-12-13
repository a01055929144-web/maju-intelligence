import { headers } from "next/headers";
import QRCode from "qrcode";
import { CompanySalesLinkCard } from "@/components/company-sales-link-card";
import { companySalesLinkCode } from "@/domains/pricing/company-sales-link";
import { signupReviewReady } from "@/lib/pricing/company-sales-link";
import { publicDocumentSignupEnabled } from "@/lib/pricing/public-document-order-feature";
import { getStorePublicBaseUrl } from "@/lib/store/07-store-owner-provisioning";

export async function CompanySalesLinkSection({ companyId, previewCompanyId }: { companyId: string; previewCompanyId?: string }) {
  const request = await headers();
  const base = getStorePublicBaseUrl() ?? `${request.get("x-forwarded-proto") || "https"}://${request.get("host")}`;
  const url = `${base}/s/${companySalesLinkCode(companyId)}`;
  const blocked = !(await signupReviewReady(companyId)) ? "가입 승인 대기 설정(DB) 전이라 링크를 열지 않습니다. 관리자에게 문의해 주세요."
    : !publicDocumentSignupEnabled(companyId) ? "매장 가입 받기가 꺼져 있어 링크에서 가입할 수 없습니다. 관리자에게 문의해 주세요." : null;
  return <CompanySalesLinkCard blocked={blocked} qr={await QRCode.toDataURL(url, { errorCorrectionLevel: "M", margin: 4, width: 512 })}
    reviewHref={previewCompanyId ? `/partners/new-stores?companyId=${encodeURIComponent(previewCompanyId)}` : "/partners/new-stores"} url={url} />;
}
