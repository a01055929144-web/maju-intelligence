import { supabaseRequest } from "../store";
import { isFeatureEnabled } from "../feature-flags";
import { documentSharingEnabled } from "./document-share-feature";
import { ensureCompanyLink, systemActor } from "./company-links";
import { companySalesLinkCode } from "../../domains/pricing/company-sales-link";
import { publicDocumentSignupEnabled } from "./public-document-order-feature";

export function companySalesLinkEnabled(companyId: string) {
  return isFeatureEnabled("COMPANY_SALES_LINK", companyId) && isFeatureEnabled("COMPANY_LINK_UNIFY", companyId) && documentSharingEnabled(companyId);
}

/**
 * 공개 링크 가입이 "승인 대기"로 시작하도록 DB에 켜져 있는가(20261213-company-sales-link.sql).
 * 칸이 없거나 읽지 못하면 false — 승인 없이 매장이 생기는 링크는 열지 않는다.
 */
export async function signupReviewReady(companyId: string) {
  const rows = await supabaseRequest<Array<{ public_signup_needs_review: boolean }>>(
    `companies?select=public_signup_needs_review&id=eq.${encodeURIComponent(companyId)}&limit=1`).catch(() => []);
  return rows[0]?.public_signup_needs_review === true;
}

/** 회사 영업 링크가 지금 보낼 곳: 기본 단가표의 공개 링크. 열 수 없으면 null. */
export async function resolveCompanySalesLink(companyId: string) {
  if (!companySalesLinkEnabled(companyId) || !(await signupReviewReady(companyId))) return null;
  return (await ensureCompanyLink(companyId, systemActor(companyId, "company-sales-link")))?.publicUrl ?? null;
}

/**
 * 문서·견적서에 넣을 회사 영업 링크 주소(/s/co-…). 켜져 있고 승인 대기·가입 받기가 준비된 회사만.
 * base는 공개 주소의 origin(getStorePublicBaseUrl 또는 요청 호스트).
 */
export async function companySalesLinkUrl(companyId: string, base: string) {
  if (!companySalesLinkEnabled(companyId) || !publicDocumentSignupEnabled(companyId) || !(await signupReviewReady(companyId))) return undefined;
  return `${base}/s/${companySalesLinkCode(companyId)}`;
}
