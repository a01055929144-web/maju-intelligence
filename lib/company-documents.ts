import { randomUUID } from "crypto";
import { COMPANY_DOCUMENT_BUCKET } from "@/domains/organization/company-profile";
import { encodeStoragePath, getSupabaseConfig, sanitizeStorageFilename, supabaseRequest, supabaseStorageRequest } from "@/lib/store";

/** 회사 자료함(영업 표지·회사소개서·기타 서류). company_documents + company-documents 버킷. 서비스 키로만 접근. */
export const COMPANY_DOCUMENT_KINDS = { sales_flyer: "영업 표지", company_intro: "회사소개서", other: "기타 서류" } as const;
export type CompanyDocumentKind = keyof typeof COMPANY_DOCUMENT_KINDS;
export const COMPANY_LIBRARY_TYPES = ["application/pdf", "image/png", "image/jpeg"] as const;
export const COMPANY_LIBRARY_MAX_BYTES = 20 * 1024 * 1024;
export type CompanyDocument = { id: string; kind: CompanyDocumentKind; title: string; contentType: string; sizeBytes: number; createdAt: string; url: string; downloadUrl: string };
export class CompanyDocumentError extends Error { constructor(message: string, readonly status = 400) { super(message); } }

type Row = { id: string; kind: CompanyDocumentKind; title: string; storage_path: string; content_type: string; size_bytes: number; created_at: string };
const eq = (value: string) => `eq.${encodeURIComponent(value)}`;

export function isCompanyDocumentKind(value: unknown): value is CompanyDocumentKind {
  return typeof value === "string" && value in COMPANY_DOCUMENT_KINDS;
}

function cleanTitle(value: unknown) {
  const title = String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!title) throw new CompanyDocumentError("자료 이름을 입력해 주세요.");
  return title;
}

async function sign(path: string, download?: string) {
  const result = await supabaseStorageRequest<{ signedURL: string }>(`object/sign/${COMPANY_DOCUMENT_BUCKET}/${encodeStoragePath(path)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 60 * 60 }),
  });
  const config = getSupabaseConfig();
  const url = result.signedURL.startsWith("http") ? result.signedURL : `${config?.url}/storage/v1${result.signedURL}`;
  return download ? `${url}&download=${encodeURIComponent(download)}` : url;
}

function extension(contentType: string) {
  return contentType === "application/pdf" ? "pdf" : contentType === "image/png" ? "png" : "jpg";
}

export async function listCompanyDocuments(companyId: string): Promise<CompanyDocument[]> {
  const rows = await supabaseRequest<Row[]>(`company_documents?company_id=${eq(companyId)}&deleted_at=is.null&select=id,kind,title,storage_path,content_type,size_bytes,created_at&order=created_at.desc&limit=100`);
  return Promise.all(rows.filter((row) => row.storage_path.startsWith(`${companyId}/documents/`)).map(async (row) => ({
    id: row.id, kind: row.kind, title: row.title, contentType: row.content_type, sizeBytes: row.size_bytes, createdAt: row.created_at,
    url: await sign(row.storage_path).catch(() => ""),
    downloadUrl: await sign(row.storage_path, `${row.title}.${extension(row.content_type)}`).catch(() => ""),
  })));
}

/** 링크 관리에서 바로 여는 최신 영업 표지. 없으면 "". */
export async function latestSalesFlyerUrl(companyId: string) {
  const rows = await supabaseRequest<Row[]>(`company_documents?company_id=${eq(companyId)}&kind=eq.sales_flyer&deleted_at=is.null&select=storage_path&order=created_at.desc&limit=1`).catch(() => []);
  const path = rows[0]?.storage_path;
  return path && path.startsWith(`${companyId}/documents/`) ? sign(path).catch(() => "") : "";
}

export async function uploadCompanyLibraryDocument(input: { companyId: string; kind: unknown; title: unknown; filename: string; contentType: string; bytes: ArrayBuffer; actorName: string }) {
  if (!isCompanyDocumentKind(input.kind)) throw new CompanyDocumentError("자료 종류를 골라 주세요.");
  if (!(COMPANY_LIBRARY_TYPES as readonly string[]).includes(input.contentType)) throw new CompanyDocumentError("PDF·JPG·PNG만 올릴 수 있습니다.");
  if (!input.bytes.byteLength || input.bytes.byteLength > COMPANY_LIBRARY_MAX_BYTES) throw new CompanyDocumentError("20MB 이하 파일만 올릴 수 있습니다.");
  const title = cleanTitle(input.title);
  const path = `${input.companyId}/documents/${randomUUID()}-${sanitizeStorageFilename(input.filename)}`;
  await supabaseStorageRequest(`object/${COMPANY_DOCUMENT_BUCKET}/${encodeStoragePath(path)}`, {
    method: "POST", headers: { "Content-Type": input.contentType, "x-upsert": "false" }, body: input.bytes,
  });
  await supabaseRequest("company_documents", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
    company_id: input.companyId, kind: input.kind, title, storage_path: path, content_type: input.contentType,
    size_bytes: input.bytes.byteLength, created_by: input.actorName.slice(0, 60),
  }) });
}

export async function updateCompanyLibraryDocument(companyId: string, id: string, patch: { title?: unknown; kind?: unknown; remove?: boolean }) {
  const body: Record<string, unknown> = {};
  if (patch.title !== undefined) body.title = cleanTitle(patch.title);
  if (patch.kind !== undefined) { if (!isCompanyDocumentKind(patch.kind)) throw new CompanyDocumentError("자료 종류를 골라 주세요."); body.kind = patch.kind; }
  if (patch.remove) body.deleted_at = new Date().toISOString();
  if (!Object.keys(body).length) throw new CompanyDocumentError("바꿀 내용이 없습니다.");
  const rows = await supabaseRequest<unknown[]>(`company_documents?company_id=${eq(companyId)}&id=${eq(id)}&deleted_at=is.null`, {
    method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(body),
  });
  if (!rows?.length) throw new CompanyDocumentError("자료를 찾을 수 없습니다.", 404);
}
