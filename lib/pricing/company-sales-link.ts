import { supabaseRequest } from "../store";
import { isFeatureEnabled } from "../feature-flags";
import { documentSharingEnabled } from "./document-share-feature";
import { ensureCompanyLink, systemActor } from "./company-links";
import { companySalesLinkCode, normalizeCompanySalesSlug } from "../../domains/pricing/company-sales-link";
import { publicDocumentSignupEnabled } from "./public-document-order-feature";
import { resolveDropSource } from "../../application/analytics/drop-funnel";

export function companySalesLinkEnabled(companyId: string) {
  return isFeatureEnabled("COMPANY_SALES_LINK", companyId) && isFeatureEnabled("COMPANY_LINK_UNIFY", companyId) && documentSharingEnabled(companyId);
}

/**
 * 공개 링크 가입이 "승인 대기"로 시작하도록 DB에 켜져 있는가(20261213-company-sales-link.sql).
 * 2026-12-14 대표 결정으로 영업 링크는 더 이상 승인을 요구하지 않는다(카카오 가입 = 바로 사용, 사업자 상태 확인은 그대로).
 * 회사가 원하면 이 설정을 켜서 승인 대기를 쓸 수 있고, 화면 안내용으로만 읽는다.
 */
export async function signupReviewReady(companyId: string) {
  const rows = await supabaseRequest<Array<{ public_signup_needs_review: boolean }>>(
    `companies?select=public_signup_needs_review&id=eq.${encodeURIComponent(companyId)}&limit=1`).catch(() => []);
  return rows[0]?.public_signup_needs_review === true;
}

/** 회사 영업 링크가 지금 보낼 곳: 기본 단가표의 공개 링크. 열 수 없으면 null. */
export async function resolveCompanySalesLink(companyId: string) {
  if (!companySalesLinkEnabled(companyId)) return null;
  return (await ensureCompanyLink(companyId, systemActor(companyId, "company-sales-link")))?.publicUrl ?? null;
}

/**
 * 문서·견적서에 넣을 회사 영업 링크 주소(/s/co-…). 켜져 있고 가입 받기가 준비된 회사만.
 * base는 공개 주소의 origin(getStorePublicBaseUrl 또는 요청 호스트).
 */
export async function companySalesLinkUrl(companyId: string, base: string, sourceCode?: string) {
  if (!companySalesLinkEnabled(companyId) || !publicDocumentSignupEnabled(companyId)) return undefined;
  return companySalesLinkPath(companyId, sourceCode).then((path) => `${salesLinkBase(base)}${path}`);
}

/**
 * 영업 링크·QR에 찍을 주소 앞부분. SALES_LINK_BASE_URL(짧은 도메인, 예: https://maju-go.vercel.app)이 있으면 그것,
 * 없으면 기본 주소. 짧은 도메인은 기본 주소로 넘겨주는(redirect) 도메인이어야 한다 — 로그인·가입은 기본 주소에서.
 */
export function salesLinkBase(fallback: string) {
  const value = (process.env.SALES_LINK_BASE_URL || "").trim().replace(/\/+$/, "");
  return /^https:\/\/[a-z0-9.-]+$/i.test(value) ? value : fallback;
}

/** 회사 짧은 링크 이름. 칸이 없거나(SQL 전) 읽지 못하면 null → 긴 링크 사용. */
export async function readCompanySalesSlug(companyId: string) {
  const rows = await supabaseRequest<Array<{ sales_link_slug: string | null }>>(
    `companies?select=sales_link_slug&id=eq.${encodeURIComponent(companyId)}&limit=1`).catch(() => []);
  return normalizeCompanySalesSlug(rows[0]?.sales_link_slug);
}

/** 영업 링크 경로: 짧은 이름이 있으면 /c/<이름>, 없으면 /s/co-<회사 id>. 둘 다 같은 곳으로 간다. */
export async function companySalesLinkPath(companyId: string, sourceCode?: string) {
  const slug = await readCompanySalesSlug(companyId);
  const path = slug ? `/c/${slug}` : `/s/${companySalesLinkCode(companyId)}`;
  const validSource = sourceCode ? await resolveDropSource(companyId, sourceCode).catch(() => null) : null;
  return validSource ? `${path}?sourceCode=${encodeURIComponent(validSource)}` : path;
}

export async function companyIdBySalesSlug(slug: string) {
  const normalized = normalizeCompanySalesSlug(slug);
  if (!normalized) return null;
  const rows = await supabaseRequest<Array<{ id: string }>>(
    `companies?select=id&sales_link_slug=eq.${encodeURIComponent(normalized)}&limit=1`).catch(() => []);
  return rows[0]?.id ?? null;
}

export class CompanySalesSlugError extends Error { constructor(message: string, readonly status = 400) { super(message); } }

/** 짧은 링크 이름 저장. null이면 지움(긴 링크로 돌아감). 옛 /s/co-… 링크는 계속 열린다. */
export async function saveCompanySalesSlug(companyId: string, value: unknown) {
  const empty = value === null || String(value ?? "").trim() === "";
  const slug = empty ? null : normalizeCompanySalesSlug(value);
  if (!empty && !slug) throw new CompanySalesSlugError("영문 소문자·숫자·-로 2~20자를 입력해 주세요.");
  try {
    await supabaseRequest(`companies?id=eq.${encodeURIComponent(companyId)}`, {
      method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ sales_link_slug: slug }),
    });
  } catch (error) {
    const text = error instanceof Error ? error.message : "";
    if (text.includes("23505") || text.includes("duplicate")) throw new CompanySalesSlugError("이미 다른 회사가 쓰는 이름입니다. 다른 이름을 골라 주세요.", 409);
    throw error;
  }
  return slug;
}
