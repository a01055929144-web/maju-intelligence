import { createHash } from "crypto";
import { supabaseRequest } from "../store";
import { isId } from "../../domains/pricing/document";
import { listActivePublicLinks, preparePublicLinkAs, revokePublicLinkById } from "./document-share";

type DocRow = { id: string; content?: { title?: unknown; marginTemplateId?: unknown } | null; updated_at: string; archived_at?: string | null };
type Version = { id: string; document_id: string; version: number };
const q = (id: string) => encodeURIComponent(id);

export function systemActor(company: string, who: string) {
  return createHash("sha256").update(`${company}:cx140:${who}`).digest("hex");
}
function titleOf(doc: DocRow) {
  const t = doc.content?.title;
  return typeof t === "string" && t.trim() ? t.trim().slice(0, 80) : "단가표";
}

type DocKind = "sheet" | "quote";
type KindedDocRow = DocRow & { kind?: string | null };

/** 회사의 문서 후보: 보관되지 않았고 게시본이 있는 것, 최근 수정 순. 기본은 단가표(sheet)만. */
async function publishedDocuments(company: string, kinds: readonly DocKind[] = ["sheet"]) {
  const kindFilter = kinds.length === 1 ? `kind=eq.${kinds[0]}` : `kind=in.(${kinds.join(",")})`;
  const docs = (await supabaseRequest<KindedDocRow[]>(`pricing_documents?company_id=eq.${q(company)}&${kindFilter}&select=*&order=updated_at.desc&limit=100`)).filter(d => !d.archived_at);
  if (!docs.length) return [];
  const versions = await supabaseRequest<Version[]>(
    `pricing_document_versions?company_id=eq.${q(company)}&document_id=in.(${docs.map(d => d.id).join(",")})&published_at=not.is.null&select=id,document_id,version&order=version.desc&limit=1000`);
  const latest = new Map<string, string>();
  for (const v of versions) if (!latest.has(v.document_id)) latest.set(v.document_id, v.id);
  return docs.filter(d => latest.has(d.id)).map(d => ({
    id: d.id, kind: (d.kind === "quote" ? "quote" : "sheet") as DocKind,
    title: d.kind === "quote" && !(typeof d.content?.title === "string" && d.content.title.trim()) ? "견적서" : titleOf(d),
    templateId: isId(d.content?.marginTemplateId) ? String(d.content?.marginTemplateId) : null,
    latestVersionId: latest.get(d.id)!
  }));
}

const sheets = (company: string) => publishedDocuments(company, ["sheet"]);

async function pointer(company: string) {
  const rows = await supabaseRequest<Array<{ document_id: string }>>(`pricing_default_public_documents?company_id=eq.${q(company)}&select=document_id&limit=1`).catch(() => []);
  return rows[0]?.document_id ?? null;
}

/** 지정한 기본 단가표, 없으면 가장 최근 게시한 sheet. */
export async function defaultSalesSheetId(company: string) {
  const [docs, pinned] = await Promise.all([sheets(company), pointer(company)]);
  return (docs.find(doc => doc.id === pinned) ?? docs[0])?.id ?? null;
}

export async function companyLinkOverview(company: string) {
  const [docs, links, pinned] = await Promise.all([sheets(company), listActivePublicLinks(company), pointer(company)]);
  const defaultDoc = docs.find(d => d.id === pinned) ?? docs[0] ?? null;
  const title = new Map(docs.map(d => [d.id, d.title]));
  return {
    defaultDocumentId: defaultDoc?.id ?? null, defaultPinned: Boolean(pinned && defaultDoc?.id === pinned),
    documents: docs.map(d => ({ id: d.id, title: d.title })),
    links: links.map(l => ({ ...l, title: title.get(l.documentId) ?? "단가표", isDefault: l.documentId === defaultDoc?.id,
      duplicateCount: links.filter(o => o.documentId === l.documentId).length })),
  };
}

export async function setDefaultDocument(company: string, actor: string, documentId: string) {
  if (!isId(documentId) || !(await sheets(company)).some(d => d.id === documentId)) return false;
  await supabaseRequest("pricing_default_public_documents?on_conflict=company_id", { method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ company_id: company, document_id: documentId, set_by_key: actor, updated_at: new Date().toISOString() }) });
  return true;
}

/** 기본 단가표(또는 지정한 문서)의 공개 링크를 보장한다. 이미 있으면 그대로 돌려주므로 여러 번 불러도 1개. */
export async function ensureCompanyLink(company: string, actor: string, documentId?: string) {
  // 문서를 지정하면 견적서도 링크를 만들 수 있다(2026-12-14 링크 정리: 단가표·견적서마다 링크 1개). 기본은 단가표만.
  const docs = await publishedDocuments(company, documentId ? ["sheet", "quote"] : ["sheet"]);
  const pinned = await pointer(company);
  const doc = docs.find(d => d.id === (documentId ?? pinned)) ?? (documentId ? null : docs[0]);
  if (!doc) return null;
  const link = await preparePublicLinkAs(company, actor, doc.id, doc.latestVersionId);
  return { shareLinkId: link.shareLinkId, documentId: doc.id, publicUrl: link.publicUrl, expiresAt: link.expiresAt };
}

export const revokeCompanyLink = revokePublicLinkById;

export type CompanyDocumentLinkItem = {
  documentId: string; kind: DocKind; title: string; isDefault: boolean;
  link: { id: string; publicUrl: string; expiresAt: string; viewCount: number; lastViewedAt: string | null } | null;
  duplicateCount: number;
};

/** 링크 화면용: 게시한 단가표·견적서마다 한 줄(링크가 있으면 그 링크, 없으면 null). 문서당 링크는 1개가 원칙. */
export async function companyDocumentLinkItems(company: string, defaultDocumentId: string | null): Promise<CompanyDocumentLinkItem[]> {
  const [docs, links] = await Promise.all([publishedDocuments(company, ["sheet", "quote"]), listActivePublicLinks(company)]);
  return docs.map(doc => {
    const mine = links.filter(link => link.documentId === doc.id);
    const link = mine[mine.length - 1];
    return {
      documentId: doc.id, kind: doc.kind, title: doc.title, isDefault: doc.id === defaultDocumentId,
      link: link ? { id: link.id, publicUrl: link.publicUrl, expiresAt: link.expiresAt, viewCount: link.viewCount, lastViewedAt: link.lastViewedAt } : null,
      duplicateCount: mine.length
    };
  });
}


export type CompanyCatalogLinkItem = {
  templateId: string; name: string; hidePrices: boolean; storeCount: number;
  document: { documentId: string; title: string } | null; otherDocuments: number;
  link: CompanyDocumentLinkItem["link"];
};

/**
 * 카탈로그 링크(2026-12-14 대표 결정): 카탈로그마다 그 카탈로그로 만든 최신 단가표의 공개 링크 1개.
 * 프랜차이즈·체인·다매장 점주 영업, 기존 거래 매장 옮기기에 쓴다. 이 링크로 가입하면 그 카탈로그가 정해진다(catalog-signup).
 */
export async function companyCatalogLinkItems(company: string): Promise<CompanyCatalogLinkItem[]> {
  const [templates, docs, links, customers] = await Promise.all([
    supabaseRequest<Array<{ id: string; name: string; hide_prices?: boolean | null }>>(
      `margin_templates?company_id=eq.${q(company)}&archived_at=is.null&select=id,name,hide_prices&order=name.asc&limit=200`),
    publishedDocuments(company, ["sheet"]),
    listActivePublicLinks(company),
    supabaseRequest<Array<{ margin_template_id: string | null }>>(
      `normalized_customers?company_id=eq.${q(company)}&margin_template_id=not.is.null&select=margin_template_id&limit=5000`).catch(() => [])
  ]);
  const stores = new Map<string, number>();
  for (const row of customers) if (row.margin_template_id) stores.set(row.margin_template_id, (stores.get(row.margin_template_id) ?? 0) + 1);
  return templates.map((template) => {
    const mine = docs.filter((doc) => doc.templateId === template.id);
    const doc = mine[0] ?? null;
    const docLinks = doc ? links.filter((link) => link.documentId === doc.id) : [];
    const link = docLinks[docLinks.length - 1];
    return {
      templateId: template.id, name: template.name, hidePrices: template.hide_prices === true, storeCount: stores.get(template.id) ?? 0,
      document: doc ? { documentId: doc.id, title: doc.title } : null, otherDocuments: Math.max(0, mine.length - 1),
      link: link ? { id: link.id, publicUrl: link.publicUrl, expiresAt: link.expiresAt, viewCount: link.viewCount, lastViewedAt: link.lastViewedAt } : null
    };
  });
}