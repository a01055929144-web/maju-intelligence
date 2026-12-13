import { readPublicDocumentOrderFooter } from "./document-order-footer";
import { createHash, randomUUID } from "crypto";
import type { DocumentScope } from "../../application/pricing/documents";
import { DocumentSendError, type DocumentSendInput, type DocumentSendResult } from "../../domains/pricing/document-send";
import { parseDocument, isId, koreaDay, visibleDocumentLines, withLivePromotions, type DocumentContent, type DocumentVersion } from "../../domains/pricing/document";
import { documentOrderExpiry, publicDocumentLinkExpiry, publicDocumentOutput, brandedDocumentSharePreview, type PrepareDocumentShare, type PreparedDocumentShare, type DocumentShareImage } from "../../domains/pricing/document-share";
import { supabaseRequest } from "../store";
import { documentSharingEnabled } from "./document-share-feature";
import { withCatalogPriceVisibility } from "./catalog-price-visibility-feature";
import { getStoreSession } from "../auth";
import { quoteAcceptanceEnabled } from "./acceptance-feature";
import { publicDocumentOrderEntryEnabled, publicDocumentShoppingEnabled, publicDocumentSignupEnabled, publicDocumentOrderGuidanceEnabled } from "./public-document-order-feature";
import { equalShareHash, issueDocumentShareToken, issueDocumentShortCode, verifyDocumentShortCode, shareRequesterHash, verifyDocumentShareToken } from "./document-share-token";
import { industryBasketsEnabled } from "./industry-basket-feature";
import { documentSharePreview } from "../../domains/pricing/industry-basket";
import { documentShareBrandingEnabled } from "./document-share-branding-feature";
import { documentExtensionServerEnabled } from "./document-extension-server";
import { isFeatureEnabled } from "../feature-flags";
import { readPublishedPriceDirections } from "./storefront-price-direction";

type ShareRow = {
  id: string; company_id: string; document_id: string; document_version_id: string; lead_id: string | null;
  idempotency_key: string; created_by_key: string; token_nonce: string; token_hash: string;
  ttl_days: number | null; created_at: string; expires_at: string; revoked_at: string | null; send_id: string | null;
  preview_id: string | null; preview_title: string | null; preview_description: string | null;
};
const shareFields = "id,company_id,document_id,document_version_id,lead_id,idempotency_key,created_by_key,token_nonce,token_hash,ttl_days,created_at,expires_at,revoked_at,send_id,preview_id,preview_title,preview_description";
function missing(): never { throw new DocumentSendError("공유 문서를 사용할 수 없습니다.", 404); }
function enabled(scope: DocumentScope) {
  if (!scope.sharingEnabled || !documentSharingEnabled(scope.companyId)) missing();
}
function path(table: string, company: string, query: string) {
  return `${table}?company_id=eq.${encodeURIComponent(company)}&${query}`;
}
async function link(scope: DocumentScope, id: string) {
  enabled(scope);
  const rows = await supabaseRequest<ShareRow[]>(path("pricing_document_share_links", scope.companyId, `id=eq.${id}&select=${shareFields}&limit=1`));
  const row = rows[0];
  if (!row || row.created_by_key !== scope.actor) missing();
  return row;
}
function publicUrl(row: ShareRow) {
  const issued = issueDocumentShareToken(row.id, row.token_nonce);
  if (!equalShareHash(issued.hash, row.token_hash))
    throw new DocumentSendError("링크 설정이 변경됐습니다. 기존 링크를 회수하고 새 링크를 준비해 주세요.", 409);
  if (row.lead_id === null && documentShareBrandingEnabled(row.company_id)) return `/s/${issueDocumentShortCode(row.id)}`;
  return row.preview_id ? `/q/${row.preview_id}#${issued.token}` : `/pricing-document#${issued.token}`;
}
async function published(company: string, versionId: string, actor?: string): Promise<DocumentVersion> {
  const versions = await supabaseRequest<Array<{ id: string; document_id: string; version: number; revision: number; content: DocumentContent; published_at: string }>>(
    path("pricing_document_versions", company, `id=eq.${versionId}&select=id,document_id,version,revision,content,published_at&limit=1`));
  const v = versions[0];
  if (!v || !v.published_at) missing();
  // Reading the row as a whole lets an optional archive column remain backward compatible.
  const docs = await supabaseRequest<Array<{ id: string; kind: string; owner_key: string; archived_at?: string | null }>>(
    path("pricing_documents", company, `id=eq.${v.document_id}&select=*&limit=1`));
  const d = docs[0];
  if (!d || d.archived_at || (d.kind !== "sheet" && d.kind !== "quote") || (actor && d.kind === "quote" && d.owner_key !== actor)) missing();
  const content = parseDocument(v.content);
  if (content.kind !== d.kind) missing();
  return { id: v.id, documentId: v.document_id, version: v.version, revision: v.revision,
    publishedAt: v.published_at, content, unavailablePromotions: [] };
}
async function assertLead(company: string, leadId: string) {
  const rows = await supabaseRequest<Array<{ id: string }>>(path("business_permit_leads", company,
    `id=eq.${leadId}&merged_into_lead_id=is.null&select=id&limit=1`));
  if (!rows.length) missing();
}
export async function limitDocumentShare(company: string, identity: string, action: "prepare" | "read", id: string) {
  const result = await supabaseRequest<string>("rpc/pricing_s2_public_request_guard", { method: "POST", body: JSON.stringify({
    p_company_id: company, p_route_key: `lead-document-${action}-v1`, p_requester_hash: shareRequesterHash(identity),
    p_payload: { shareLinkId: id }, p_limit: action === "prepare" ? 10 : 20,
  }) });
  if (result === "rate_limited") throw new DocumentSendError("요청이 많습니다. 잠시 후 다시 시도해 주세요.", 429);
  if (result !== "allowed") throw new DocumentSendError("요청을 확인하지 못했습니다. 다시 시도해 주세요.", 503);
}
/** 회수되지 않은 공개 링크(만료일은 보지 않는다 — 만료는 최신 게시본을 따라 연장되고, 새 링크는 회수한 뒤에만 만든다). */
async function activePublicLink(company: string, documentId: string) {
  const rows = await supabaseRequest<ShareRow[]>(path("pricing_document_share_links", company,
    `document_id=eq.${documentId}&lead_id=is.null&send_id=is.null&revoked_at=is.null&select=${shareFields}&order=created_at.asc&limit=1`));
  return rows[0] ?? null;
}
async function reusedShare(row: ShareRow): Promise<PreparedDocumentShare> {
  let expiresAt = row.expires_at;
  if (isFeatureEnabled("COMPANY_LINK_UNIFY", row.company_id)) {
    const latest = await published(row.company_id, (await latestDocumentShareHead(row)).document_version_id, row.created_by_key);
    const wanted = publicDocumentLinkExpiry(latest.content.validUntil);
    // 새 게시본의 기간에 맞춰 같은 링크의 만료일만 늘린다(줄이지는 않는다).
    if (Date.parse(wanted) > Date.parse(expiresAt)) {
      const updated = await supabaseRequest<Array<{ expires_at: string }>>(path("pricing_document_share_links", row.company_id,
        `id=eq.${row.id}&document_id=eq.${row.document_id}&lead_id=is.null&send_id=is.null&revoked_at=is.null&expires_at=eq.${encodeURIComponent(row.expires_at)}&select=expires_at`),
        { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ expires_at: wanted }) });
      if (updated.length !== 1 || Date.parse(updated[0].expires_at) !== Date.parse(wanted))
        throw new DocumentSendError("공개 링크 상태가 변경됐습니다. 다시 확인해 주세요.", 409);
      expiresAt = updated[0].expires_at;
    }
  } else if (Date.parse(expiresAt) <= Date.now())
    throw new DocumentSendError("기간이 지난 공개 링크가 있습니다. 링크 관리에서 회수한 뒤 새로 만들어 주세요.", 409);
  return { shareLinkId: row.id, sendId: null, documentId: row.document_id, documentVersionId: row.document_version_id,
    publicUrl: publicUrl(row), expiresAt, deliveryRecorded: false };
}
export async function prepareDocumentShare(scope: DocumentScope, input: PrepareDocumentShare): Promise<PreparedDocumentShare> {
  enabled(scope);
  if (input.leadId === null && !publicDocumentOrderEntryEnabled(scope.companyId)) missing();
  const id = randomUUID();
  await limitDocumentShare(scope.companyId, `actor:${scope.actor}`, "prepare", id);
  const keyPath = path("pricing_document_share_links", scope.companyId, `idempotency_key=eq.${input.idempotencyKey}&select=${shareFields}&limit=1`);
  const existing = (await supabaseRequest<ShareRow[]>(keyPath))[0];
  if (existing && (existing.document_id !== input.documentId || existing.document_version_id !== input.documentVersionId || existing.lead_id !== input.leadId ||
    existing.ttl_days !== input.ttlDays || existing.created_by_key !== scope.actor))
    throw new DocumentSendError("같은 재시도 키에 다른 공유 요청이 있습니다. 기존 요청을 확인해 주세요.", 409);
  const version = await published(scope.companyId, input.documentVersionId, scope.actor);
  if (version.documentId !== input.documentId) throw new DocumentSendError("선택한 문서와 게시 버전이 다릅니다. 다시 확인해 주세요.", 409);
  if (!existing && version.content.validUntil < koreaDay()) missing();
  if (input.leadId !== null) await assertLead(scope.companyId, input.leadId);
  if (existing && input.leadId === null) {
    if (existing.revoked_at) missing();
    return reusedShare(existing);
  }
  const issued = issueDocumentShareToken(id);
  const preview = input.leadId === null && documentShareBrandingEnabled(scope.companyId)
    ? brandedDocumentSharePreview(version.content)
    : industryBasketsEnabled(scope.companyId)
    ? documentSharePreview({ companyName: version.content.companyName, documentTitle: version.content.title, industry: version.content.industry, validUntil: version.content.validUntil })
    : null;
  const previewId = preview ? randomUUID() : null;
  const expected = { company_id: scope.companyId, document_id: version.documentId, document_version_id: version.id,
    lead_id: input.leadId, idempotency_key: input.idempotencyKey, created_by_key: scope.actor, ttl_days: input.ttlDays };
  // CX-140: 문서당 활성 공개 링크 1개. 이미 있으면 새로 만들지 않고 가장 오래된(이미 퍼진) 링크를 돌려준다.
  if (!existing && input.leadId === null) { const active = await activePublicLink(scope.companyId, version.documentId); if (active) return reusedShare(active); }
  if (!existing) try { await supabaseRequest("pricing_document_share_links?on_conflict=company_id,idempotency_key", {
    method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify({ ...expected, id, token_nonce: issued.nonce, token_hash: issued.hash,
      preview_id: previewId, preview_title: preview?.title || null, preview_description: preview?.description || null }),
  }); } catch (error) {
    // 동시에 만들면 DB 부분 unique 인덱스가 한쪽을 막는다 → 먼저 만들어진 링크를 돌려준다.
    const active = input.leadId === null && error instanceof Error && /pricing_public_share_link_one_per_document_uq|duplicate key|23505/.test(error.message) ? await activePublicLink(scope.companyId, version.documentId) : null;
    if (!active) throw error;
    return reusedShare(active);
  }
  const saved = existing || (await supabaseRequest<ShareRow[]>(keyPath))[0];
  if (!saved) throw new Error("Share preparation unconfirmed");
  if (Object.entries(expected).some(([key, value]) => saved[key as keyof ShareRow] !== value))
    throw new DocumentSendError("같은 재시도 키에 다른 공유 요청이 있습니다. 기존 요청을 확인해 주세요.", 409);
  if (saved.revoked_at || Date.parse(saved.expires_at) <= Date.now()) missing();
  if (input.leadId === null && Date.parse(saved.expires_at) !== Date.parse(publicDocumentLinkExpiry(version.content.validUntil)))
    throw new DocumentSendError("공개 QR의 열람기간 설정을 확인하지 못했습니다. 발행 회사에 문의해 주세요.", 503);
  return { shareLinkId: saved.id, sendId: null, documentId: saved.document_id, documentVersionId: saved.document_version_id,
    publicUrl: publicUrl(saved), expiresAt: saved.expires_at, deliveryRecorded: false };
}
/** CX-140: 회사의 활성 공개 링크 목록(조회수·마지막 열람·만료일 포함). 회사 경계는 company_id 조건으로만 정한다. */
export async function listActivePublicLinks(company: string) {
  const now = encodeURIComponent(new Date().toISOString());
  const rows = await supabaseRequest<Array<ShareRow & { view_count: number | null; first_viewed_at: string | null; last_viewed_at: string | null }>>(
    path("pricing_document_share_links", company,
      `lead_id=is.null&send_id=is.null&revoked_at=is.null&expires_at=gt.${now}&select=${shareFields},view_count,first_viewed_at,last_viewed_at&order=created_at.asc&limit=500`));
  return rows.map(row => ({ id: row.id, documentId: row.document_id, createdAt: row.created_at, publicUrl: publicUrl(row), expiresAt: row.expires_at,
    viewerPath: `/pricing-document#${issueDocumentShareToken(row.id, row.token_nonce).token}`,
    viewCount: Number(row.view_count ?? 0), firstViewedAt: row.first_viewed_at, lastViewedAt: row.last_viewed_at }));
}
export async function revokePublicLinkById(company: string, id: string) {
  const rows = await supabaseRequest<Array<{ id: string }>>(path("pricing_document_share_links", company,
    `id=eq.${id}&lead_id=is.null&send_id=is.null&revoked_at=is.null`), { method: "PATCH", headers: { Prefer: "return=representation" },
    body: JSON.stringify({ revoked_at: new Date().toISOString() }) });
  return rows.length === 1;
}
/** 서버 호출용 공개 링크 준비: 이미 있으면 그 링크를 돌려준다(prepareDocumentShare의 CX-140 규칙). */
export async function preparePublicLinkAs(company: string, actor: string, documentId: string, documentVersionId: string) {
  return prepareDocumentShare({ companyId: company, actor, manager: true, sharingEnabled: true },
    { documentId, documentVersionId, leadId: null, idempotencyKey: randomUUID(), ttlDays: null });
}
export async function revokeDocumentShare(scope: DocumentScope, id: string) {
  const row = await link(scope, id);
  await supabaseRequest(path("pricing_document_share_links", scope.companyId, `id=eq.${id}&revoked_at=is.null`), {
    method: "PATCH", body: JSON.stringify({ revoked_at: new Date().toISOString() }),
  });
  const confirmed = await link(scope, id);
  if (!confirmed.revoked_at) throw new Error("Share revocation unconfirmed");
  return { shareLinkId: row.id, revoked: true };
}
export async function validateShareDelivery(scope: DocumentScope, input: DocumentSendInput) {
  const row = await link(scope, input.shareLinkId!);
  if (row.lead_id === null) throw new DocumentSendError("일반 공개 링크는 리드 전달 기록으로 저장할 수 없습니다.", 409);
  if (!row.send_id && (row.revoked_at || Date.parse(row.expires_at) <= Date.now())) missing();
  if (row.document_version_id !== input.documentVersionId || row.lead_id !== input.leadId ||
    row.idempotency_key !== input.idempotencyKey || input.customerId !== null)
    throw new DocumentSendError("준비한 링크와 실제 전달 내용을 확인해 주세요.", 409);
  const version = await published(scope.companyId, input.documentVersionId, scope.actor);
  if (version.documentId !== row.document_id) missing();
  await assertLead(scope.companyId, row.lead_id);
  publicUrl(row); // Key rotation must fail before creating a delivery record.
  return row;
}
export async function recordSharedDocumentDelivery(scope: DocumentScope, input: DocumentSendInput): Promise<DocumentSendResult> {
  const row = await validateShareDelivery(scope, input);
  let result: DocumentSendResult;
  try {
    result = await supabaseRequest<DocumentSendResult>("rpc/record_pricing_lead_share_delivery", { method: "POST", body: JSON.stringify({
      p_company_id: scope.companyId, p_actor: scope.actor, p_share_link_id: row.id, p_document_id: row.document_id,
      p_document_version_id: row.document_version_id, p_lead_id: row.lead_id, p_idempotency_key: input.idempotencyKey,
      p_template_id: input.templateId, p_channel: input.channel, p_actor_name: scope.actorName || "이름 미등록 직원",
    }) });
  } catch (error) {
    if (error instanceof Error && /share_delivery_conflict|share_action_conflict/.test(error.message))
      throw new DocumentSendError("같은 재시도 키에 다른 전달 내용이 있습니다. 기존 요청을 확인해 주세요.", 409);
    if (error instanceof Error && /share_document_not_found|share_lead_not_found|share_link_unavailable/.test(error.message)) missing();
    throw error;
  }
  if (!isId(result.sendId) || result.leadActionId !== result.sendId || result.documentId !== row.document_id || result.documentVersionId !== row.document_version_id)
    throw new Error("Atomic delivery/contact record unconfirmed");
  return { sendId: result.sendId, leadActionId: result.leadActionId, documentId: result.documentId,
    documentVersionId: result.documentVersionId, publicUrl: publicUrl(row) };
}
/** Read only the issuer's explicit public opt-in; never use the sales-kit phone fallback. */
async function readPublicInquiry(companyId: string) {
  try {
    const rows = await supabaseRequest<Array<{ body: string }>>(path("company_message_templates", companyId,
      "template_key=eq.lead_dm_kit&is_active=eq.true&select=body&limit=1"));
    let settings: Record<string, unknown>;
    try { settings = JSON.parse(rows[0]?.body || "{}"); }
    catch { return { status: "not_configured" as const }; }
    if (!settings || settings.publicContactEnabled !== true || typeof settings.contactPhone !== "string" ||
      !/^[0-9 -]{8,20}$/.test(settings.contactPhone)) return { status: "not_configured" as const };
    const phone = settings.contactPhone.replace(/[ -]/g, "");
    if (!/^0\d{8,10}$/.test(phone) && !/^1[568]\d{6}$/.test(phone)) return { status: "not_configured" as const };
    return { status: "available" as const, phone,
      label: typeof settings.contactLabel === "string" ? settings.contactLabel.trim().slice(0, 30) : "" };
  } catch { return { status: "unavailable" as const }; }
}

export type PublicDocumentView = { deviceClass: "mobile" | "desktop" | "tablet" | "unknown"; isPreviewBot: boolean; requesterHash: string | null };

export async function readPublicDocument(token: string, requester: string, view?: PublicDocumentView) {
  const { row, issuedVersionId, output, orderable, items } = await resolvePublicDocument(token, requester);
  // 긴 주소(/pricing-document#토큰)로 열어도 조회수 1회. 집계 실패가 문서 열람을 막지 않는다.
  if (view) await supabaseRequest("rpc/record_pricing_document_view_v1", { method: "POST", body: JSON.stringify({
    p_company_id: row.company_id, p_share_link_id: row.id, p_device_class: view.deviceClass,
    p_requester_hash: view.requesterHash, p_is_preview_bot: view.isPreviewBot }) }).catch(() => null);
  if (row.send_id) await supabaseRequest(path("pricing_document_sends", row.company_id,
    `id=eq.${row.send_id}&document_version_id=eq.${issuedVersionId}&lead_id=eq.${row.lead_id}&acceptance_status=eq.sent&viewed_at=is.null`), {
    method: "PATCH", body: JSON.stringify({ viewed_at: new Date().toISOString(), acceptance_status: "viewed" }),
  });
  // A session for a different distributor cannot change this document's signup flow.
  const member = row.lead_id === null && await (async () => {
    try {
      const session = await getStoreSession();
      if (!session) return false;
      const { hasAllowedStorePortalMembership } = await import("../store/07-store-portal");
      return await hasAllowedStorePortalMembership(session.authUserId, row.company_id);
    } catch { return false; }
  })();
  const orderFooter = row.lead_id === null ? await readPublicDocumentOrderFooter(row.company_id) : undefined;
  return { document: output, expiresAt: row.expires_at,
    ...(row.lead_id === null && documentShareBrandingEnabled(row.company_id) ? { brandingAvailable: true } : {}), ...(orderFooter ? { orderFooter } : {}),
    ...(row.lead_id === null ? { inquiry: await readPublicInquiry(row.company_id),
      orderGuidanceAvailable: publicDocumentOrderGuidanceEnabled(row.company_id) } : {}),
    acceptanceAvailable: Boolean(row.lead_id && row.send_id && !output.expired && quoteAcceptanceEnabled(row.company_id)),
    ...(row.lead_id === null ? { orderEntry: { available: publicDocumentSignupEnabled(row.company_id) && orderable,
      message: !orderable ? "이 문서에는 현재 주문할 품목이나 판매가가 없습니다. 발행 회사에 주문 가능한 새 문서를 요청해 주세요." : "카카오 점주 가입·주문 연결을 준비 중입니다. 발행 회사 담당자에게 문의해 주세요.",
      companyName: output.companyName, title: output.title, version: output.version,
      ...(publicDocumentShoppingEnabled(row.company_id) ? { shopping: true, cartScope: row.id,
        itemKeys: items.map(item => item?.key ?? null) } : {}), ...(member ? { member: true } : {}) } } : {}) };
}

async function currentDocumentShareHead(row: ShareRow) {
  if (!documentExtensionServerEnabled(row.company_id)) return row;
  const id = await supabaseRequest<string | null>("rpc/resolve_pricing_document_link_head_v1", {
    method: "POST", body: JSON.stringify({ p_share_link: row.id }),
  });
  return id && isId(id) ? { ...row, document_version_id: id } : row;
}

/** CX-140 ②: 공개 링크는 버전이 바뀌어도 같은 주소로 그 문서의 최신 게시본을 연다(기존 행은 수정하지 않음). */
async function latestDocumentShareHead(row: ShareRow) {
  const rows = await supabaseRequest<Array<{ id: string }>>(path("pricing_document_versions", row.company_id,
    `document_id=eq.${row.document_id}&published_at=not.is.null&select=id&order=version.desc&limit=1`));
  return rows[0] && isId(rows[0].id) ? { ...row, document_version_id: rows[0].id } : row;
}
/** CX-140: 기간이 끝난 공개 링크는 404 대신 발행 회사와 연락처를 알려 준다. */
async function throwExpiredPublic(company: string, companyName: string): Promise<never> {
  const inquiry = await readPublicInquiry(company);
  const contact = inquiry.status === "available" ? `(${inquiry.label ? `${inquiry.label} ` : ""}${inquiry.phone})` : "";
  throw new DocumentSendError(`기간이 끝난 단가표입니다. ${companyName || "발행 회사"}에 새 단가표를 요청해 주세요${contact}.`, 404);
}

/**
 * 공개 단가표를 휴대폰에서 분류별로 나눠 볼 수 있게 상품 원장의 맨 위 분류만 붙인다.
 * 분류는 가격이 아니라 공개해도 되는 정보다. 읽지 못하면 분류 없이 그대로 보여 준다.
 */
async function withPublicCategories<T extends { lines: Array<Record<string, unknown>> }>(company: string, productIds: Array<string | null | undefined>, output: T): Promise<T> {
  const ids = Array.from(new Set(productIds.filter((id): id is string => typeof id === "string" && isId(id))));
  if (!ids.length) return output;
  const categories = new Map<string, string>();
  try {
    for (let offset = 0; offset < ids.length; offset += 100) {
      const rows = await supabaseRequest<Array<{ id: string; category: string | null }>>(
        path("product_catalog", company, `id=in.(${ids.slice(offset, offset + 100).join(",")})&select=id,category&limit=100`));
      for (const row of rows) {
        const top = (row.category || "").split(">")[0]?.trim();
        if (top) categories.set(row.id, top.slice(0, 40));
      }
    }
  } catch { return output; }
  return { ...output, lines: output.lines.map((line, index) => {
    const id = productIds[index];
    const category = id ? categories.get(id) : undefined;
    return category ? { ...line, category } : line;
  }) } as T;
}

async function resolvePublicDocument(token: string, requester: string) {
  if (!documentSharingEnabled()) missing();
  const decoded = verifyDocumentShareToken(token);
  if (!decoded) missing();
  const rows = await supabaseRequest<ShareRow[]>(`pricing_document_share_links?id=eq.${decoded.id}&token_hash=eq.${decoded.hash}&select=${shareFields}&limit=1`);
  let row = rows[0];
  if (!row || !documentSharingEnabled(row.company_id) || row.revoked_at || !equalShareHash(row.token_hash, decoded.hash) ||
    row.token_nonce !== decoded.nonce || !Number.isFinite(Date.parse(row.expires_at))) missing();
  const unify = row.lead_id === null && isFeatureEnabled("COMPANY_LINK_UNIFY", row.company_id);
  if (!unify && Date.parse(row.expires_at) <= Date.now()) {
    if (row.lead_id === null && publicDocumentOrderEntryEnabled(row.company_id))
      throw new DocumentSendError("링크 열람기간이 끝났습니다. 발행 회사에 새 링크를 요청해 주세요.", 404);
    missing();
  }
  await limitDocumentShare(row.company_id, requester, "read", row.id);
  const issuedVersionId = row.document_version_id;
  if (row.lead_id === null) {
    if (!publicDocumentOrderEntryEnabled(row.company_id) || row.send_id) missing();
  } else await assertLead(row.company_id, row.lead_id);
  row = unify ? await latestDocumentShareHead(row) : await currentDocumentShareHead(row);
  const version = await published(row.company_id, row.document_version_id, row.created_by_key);
  if (version.documentId !== row.document_id) missing();
  if (unify && Date.parse(publicDocumentLinkExpiry(version.content.validUntil)) <= Date.now()) await throwExpiredPublic(row.company_id, version.content.companyName);
  const ids = Array.from(new Set(version.content.lines.flatMap(l => l.promotionId ? [l.promotionId] : [])));
  const promotions: Array<{ id: string; stock: number | null; startsOn: string; endsOn: string }> = [];
  for (let offset = 0; offset < ids.length; offset += 100) {
    const current = await supabaseRequest<Array<{ id: string; stock: number | null; starts_on: string; ends_on: string }>>(
      path("pricing_promotions", row.company_id, `id=in.(${ids.slice(offset, offset + 100).join(",")})&select=id,stock,starts_on,ends_on&limit=100`));
    promotions.push(...current.map(p => ({ id: p.id, stock: p.stock, startsOn: p.starts_on, endsOn: p.ends_on })));
  }
  const liveVersion = withLivePromotions(version, promotions);
  const day = koreaDay();
  const directions = await readPublishedPriceDirections(row.company_id, true, {
    document_id: version.documentId,
    version: version.version,
    content: version.content,
  });
  const priced = publicDocumentOutput(liveVersion, day, directions);
  const visibleOutput = row.lead_id === null ? await withCatalogPriceVisibility(row.company_id, version.content.marginTemplateId, priced) : priced;
  const output = await withPublicCategories(row.company_id, visibleDocumentLines(liveVersion, day).visible.map(line => line.productId), visibleOutput);
  const items = publicDocumentShoppingEnabled(row.company_id) && row.lead_id === null
    ? visibleDocumentLines(liveVersion, day).visible.map((line, index) =>
      isId(line.productId) && output.lines[index].price !== null ? {
        key: createHash("sha256").update(`${row.id}:${line.productId}:${line.promotionId ?? ""}`).digest("hex").slice(0, 32),
        productId: line.productId, promotionId: line.promotionId ?? null,
      } : null) : [];
  return { row, issuedVersionId, output, items, orderable: version.content.showPrice && !output.expired && output.lines.length > 0 };
}

/** Metadata is a whitelist; no token, recipient, contact, arbitrary footer or prices. */
export async function readDocumentSharePreview(previewId: string): Promise<{ title: string; description: string; image?: DocumentShareImage } | null> {
  if (!isId(previewId) || !documentSharingEnabled()) return null;
  previewId = previewId.toLowerCase();
  const rows = await supabaseRequest<ShareRow[]>(`pricing_document_share_links?or=(preview_id.eq.${previewId},id.eq.${previewId})&select=${shareFields}&limit=2`);
  if (rows.length !== 1) return null;
  const row = rows[0];
  if (!row || !documentSharingEnabled(row.company_id) ||
    !(industryBasketsEnabled(row.company_id) || (row.lead_id === null && documentShareBrandingEnabled(row.company_id))) ||
    row.revoked_at || !(row.lead_id === null && isFeatureEnabled("COMPANY_LINK_UNIFY", row.company_id) || Date.parse(row.expires_at) > Date.now()) ||
    (row.lead_id === null && !publicDocumentOrderEntryEnabled(row.company_id))) return null;
  const current = row.lead_id === null && isFeatureEnabled("COMPANY_LINK_UNIFY", row.company_id) ? await latestDocumentShareHead(row) : await currentDocumentShareHead(row);
  const version = await published(row.company_id, current.document_version_id, row.created_by_key);
  if (version.documentId !== row.document_id) return null;
  if (row.lead_id === null && documentShareBrandingEnabled(row.company_id)) {
    const output = publicDocumentOutput(version);
    return { ...brandedDocumentSharePreview(version.content), image: { companyName: output.companyName, title: output.title, itemCount: output.lines.length, validUntil: output.validUntil } };
  }
  return { title: row.preview_title || "공유 단가표", description: row.preview_description || "MAJU에서 단가표를 확인하세요." };
}

/** Existing signed public-document verification also governs the new opaque URL. */
export async function resolveDocumentShortLink(code: string, requester: string) {
  if (!documentShareBrandingEnabled() || !documentSharingEnabled()) missing();
  const shareLinkId = verifyDocumentShortCode(code);
  if (!shareLinkId) missing();
  const rows = await supabaseRequest<ShareRow[]>(`pricing_document_share_links?id=eq.${shareLinkId}&select=${shareFields}&limit=1`);
  const row = rows[0];
  if (!row || row.lead_id !== null || !documentShareBrandingEnabled(row.company_id) || !documentSharingEnabled(row.company_id)) missing();
  const issued = issueDocumentShareToken(row.id, row.token_nonce);
  if (!equalShareHash(issued.hash, row.token_hash)) missing();
  await resolvePublicDocument(issued.token, requester);
  return { previewPath: `/q/${row.preview_id || row.id}`, documentPath: `/pricing-document#${issued.token}` };
}

/** 07 server-only handoff: caller-supplied company/customer IDs are never used. */
export async function getPublicDocumentOrderContext(token: string, requester: string) {
  if (!publicDocumentOrderEntryEnabled()) missing();
  const { row, output, orderable, items } = await resolvePublicDocument(token, requester);
  if (row.lead_id !== null || !orderable) missing();
  return { companyId: row.company_id, documentId: row.document_id, documentVersionId: row.document_version_id,
    shareLinkId: row.id, items, orderExpiresAt: documentOrderExpiry(output.validUntil), expiresAt: row.expires_at, tokenHash: row.token_hash, issuerActorKey: row.created_by_key };
}
