import { allRows } from "../all-rows";
import { supabaseRequest } from "../store";
import { purchaseDocumentsEnabled } from "./purchase-documents";

type Upload = {
  id: string;
  source_file_name: string;
  status: "completed" | "processing" | "restored";
  created_at: string;
  restored_at: string | null;
  row_count: number;
  history_only_product_count: number;
};
type Source = { receipt_date: string; supplier_name: string | null };
type Document = { id: string; document_number: string; document_date: string; partner_name_snapshot: string; supplier_id: string };
const scope = (companyId: string) => `company_id=eq.${encodeURIComponent(companyId)}`;

export async function purchaseUploads(companyId: string, page: number) {
  const rows = await supabaseRequest<Upload[]>(
    `purchase_cost_date_batches_v2?select=id,source_file_name,status,created_at,restored_at,row_count,history_only_product_count&${scope(companyId)}&order=created_at.desc,id.desc&limit=11&offset=${page * 10}`);
  return { uploads: rows.slice(0, 10), more: rows.length > 10, documentsEnabled: purchaseDocumentsEnabled(companyId) };
}

export async function purchaseUploadDocuments(companyId: string, batchId: string) {
  if (!purchaseDocumentsEnabled(companyId)) return { enabled: false, documents: [] };
  const company = scope(companyId);
  const batches = await supabaseRequest<{ status: string }[]>(
    `purchase_cost_date_batches_v2?select=status&${company}&id=eq.${encodeURIComponent(batchId)}&limit=1`);
  if (batches[0]?.status !== "completed") return null;
  const lines = await allRows<Source>(path => supabaseRequest<Source[]>(path),
    `purchase_receipt_lines?select=receipt_date,supplier_name&${company}&purchase_cost_date_batch_id=eq.${encodeURIComponent(batchId)}&source=eq.upload&invalidated_at=is.null&order=id`);
  const names = new Map<string, Set<string>>();
  for (const line of lines) {
    const day = names.get(line.receipt_date) ?? new Set<string>();
    if (line.supplier_name?.trim()) day.add(line.supplier_name.trim());
    names.set(line.receipt_date, day);
  }
  // 매입 전표는 파일별이 아니라 입고일과 매입처별로 재생성된다.
  const dates = Array.from(names.keys()).sort();
  const candidates: Document[] = [];
  for (let index = 0; index < dates.length; index += 50) {
    const days = dates.slice(index, index + 50).join(",");
    const rows = await allRows<Document>(path => supabaseRequest<Document[]>(path),
      `business_documents?select=id,document_number,document_date,partner_name_snapshot,supplier_id&${company}&document_type=eq.purchase&status=eq.confirmed&source_type=eq.upload&source_key=like.purchase-receipt:*&document_date=in.(${days})&order=document_date.desc,id`);
    candidates.push(...rows);
  }
  const supplierIds = Array.from(new Set(candidates.map(row => row.supplier_id).filter(Boolean)));
  const labels = new Map<string, string[]>();
  for (let offset = 0; offset < supplierIds.length; offset += 50) {
    const ids = supplierIds.slice(offset, offset + 50).map(encodeURIComponent).join(",");
    const suppliers = await supabaseRequest<{ id: string; name: string; aliases: string[] | null }[]>(
      `product_suppliers?select=id,name,aliases&${company}&id=in.(${ids})`);
    for (const supplier of suppliers) labels.set(supplier.id, [supplier.name, ...(supplier.aliases || [])]);
  }
  const documents = candidates.filter(row => {
    const day = names.get(row.document_date);
    return [row.partner_name_snapshot, ...(labels.get(row.supplier_id) || [])].some(label => label && day?.has(label.trim()));
  }).map(({ id, document_number, document_date, partner_name_snapshot }) => ({ id, document_number, document_date, partner_name_snapshot }));
  return { enabled: true, documents };
}

export type UploadList = Awaited<ReturnType<typeof purchaseUploads>>;
export type UploadDocuments = NonNullable<Awaited<ReturnType<typeof purchaseUploadDocuments>>>;
