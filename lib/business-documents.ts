import { calculateErpTotals, type ErpTaxType } from "../domains/erp/business-document";
import { allRows } from "./all-rows";
import { supabaseRequest } from "./store";
import { remainingReturnLines, selectReturnLines, type ReturnSelection } from "../domains/erp/return-selection";

const enc = encodeURIComponent;

export type BusinessDocumentType = "sale" | "purchase" | "sale_return" | "purchase_return";
export type BusinessDocumentStatus = "draft" | "confirmed" | "cancelled";
export type BusinessDocumentLineInput = {
  productCatalogId?: string;
  supplierProductId?: string;
  productCode?: string;
  productName: string;
  specification?: string;
  unit: string;
  taxType: ErpTaxType;
  quantity: number;
  unitPrice: number;
  memo?: string;
};
export type SaveBusinessDocumentInput = {
  id?: string;
  documentType: BusinessDocumentType;
  documentDate: string;
  customerId?: string;
  supplierId?: string;
  originalDocumentId?: string;
  memo?: string;
  reason?: string;
  lines: BusinessDocumentLineInput[];
};
export type ErpActor = { name: string; userId?: string };

type DocumentRow = {
  id: string; company_id: string; document_type: BusinessDocumentType; document_number: string;
  document_date: string; status: BusinessDocumentStatus; customer_id: string | null; supplier_id: string | null;
  source_type: string | null; source_key: string | null;
  original_document_id: string | null; partner_name_snapshot: string;
  partner_business_number_snapshot: string | null; partner_representative_snapshot: string | null;
  partner_address_snapshot: string | null; partner_contact_snapshot: string | null; memo: string | null;
  taxable_supply_amount: number; exempt_supply_amount: number; tax_amount: number; total_amount: number;
  created_at: string; confirmed_at: string | null; cancelled_at: string | null;
};
type LineRow = {
  id: string; document_id: string; sort_order: number; product_catalog_id: string | null; supplier_product_id: string | null;
  product_code_snapshot: string | null; product_name_snapshot: string; specification_snapshot: string | null;
  unit_snapshot: string; tax_type_snapshot: ErpTaxType; quantity: number; unit_price: number;
  supply_amount: number; tax_amount: number; total_amount: number;
};
type SaveDocumentRpcLine = {
  product_catalog_id: string | null;
  supplier_product_id: string | null;
  product_code: string | null;
  product_name: string;
  specification: string | null;
  unit: string;
  tax_type: ErpTaxType;
  quantity: number;
  unit_price: number;
  memo: string | null;
};

export type BusinessDocumentListItem = ReturnType<typeof mapDocument>;
export type BusinessDocumentDetail = BusinessDocumentListItem & { lines: ReturnType<typeof mapLine>[] };

function mapDocument(row: DocumentRow) {
  return {
    id: row.id, companyId: row.company_id, documentType: row.document_type, documentNumber: row.document_number,
    documentDate: row.document_date, status: row.status, customerId: row.customer_id || undefined,
    sourceType: row.source_type || undefined, sourceKey: row.source_key || undefined,
    supplierId: row.supplier_id || undefined, originalDocumentId: row.original_document_id || undefined,
    partnerName: row.partner_name_snapshot,
    partnerBusinessNumber: row.partner_business_number_snapshot || undefined,
    partnerRepresentative: row.partner_representative_snapshot || undefined,
    partnerAddress: row.partner_address_snapshot || undefined,
    partnerContact: row.partner_contact_snapshot || undefined,
    memo: row.memo || undefined,
    taxableSupplyAmount: Number(row.taxable_supply_amount), exemptSupplyAmount: Number(row.exempt_supply_amount),
    taxAmount: Number(row.tax_amount), totalAmount: Number(row.total_amount), createdAt: row.created_at,
    confirmedAt: row.confirmed_at || undefined, cancelledAt: row.cancelled_at || undefined,
  };
}
function mapLine(row: LineRow) {
  return {
    id: row.id, lineNumber: row.sort_order, productCatalogId: row.product_catalog_id || undefined,
    supplierProductId: row.supplier_product_id || undefined, productCode: row.product_code_snapshot || undefined,
    productName: row.product_name_snapshot, specification: row.specification_snapshot || undefined,
    unit: row.unit_snapshot, taxType: row.tax_type_snapshot, quantity: Number(row.quantity), unitPrice: Number(row.unit_price),
    supplyAmount: Number(row.supply_amount), taxAmount: Number(row.tax_amount), totalAmount: Number(row.total_amount),
  };
}

export async function listBusinessDocuments(companyId: string, filters: {
  cursor?: string; dateFrom?: string; dateTo?: string; type?: string; status?: string; partnerId?: string; includeCancelled?: boolean;
} = {}) {
  const clauses = [
    `company_id=eq.${enc(companyId)}`,
    filters.dateFrom ? `document_date=gte.${enc(filters.dateFrom)}` : "",
    filters.dateTo ? `document_date=lte.${enc(filters.dateTo)}` : "",
    filters.type ? `document_type=eq.${enc(filters.type)}` : "",
    filters.status ? `status=eq.${enc(filters.status)}` : filters.includeCancelled ? "" : "status=neq.cancelled",
    filters.cursor ? `created_at=lt.${enc(filters.cursor)}` : "",
    filters.partnerId ? `or=(customer_id.eq.${enc(filters.partnerId)},supplier_id.eq.${enc(filters.partnerId)})` : "",
  ].filter(Boolean).join("&");
  const rows = await supabaseRequest<DocumentRow[]>(
    `business_documents?select=*&${clauses}&order=created_at.desc&limit=51`,
  );
  return { items: rows.slice(0, 50).map(mapDocument), nextCursor: rows.length > 50 ? rows[49].created_at : undefined };
}

export async function getBusinessDocument(companyId: string, id: string): Promise<BusinessDocumentDetail> {
  const [documents, lines] = await Promise.all([
    supabaseRequest<DocumentRow[]>(`business_documents?select=*&company_id=eq.${enc(companyId)}&id=eq.${enc(id)}&limit=1`),
    supabaseRequest<LineRow[]>(`business_document_lines?select=*&company_id=eq.${enc(companyId)}&document_id=eq.${enc(id)}&order=sort_order`),
  ]);
  if (!documents[0]) throw new Error("전표를 찾지 못했습니다.");
  return { ...mapDocument(documents[0]), lines: lines.map(mapLine) };
}

async function getPartnerSnapshot(companyId: string, input: SaveBusinessDocumentInput) {
  if (input.documentType.startsWith("sale")) {
    const rows = await supabaseRequest<Array<{ id: string; customer_name: string; business_registration_number: string | null; representative_name: string | null; address: string | null; phone: string | null }>>(
      `normalized_customers?select=id,customer_name,business_registration_number,representative_name,address,phone&company_id=eq.${enc(companyId)}&id=eq.${enc(input.customerId || "")}&limit=1`,
    );
    if (!rows[0]) throw new Error("매출처를 선택해 주세요.");
    return { id: rows[0].id, name: rows[0].customer_name, businessNumber: rows[0].business_registration_number, representative: rows[0].representative_name, address: rows[0].address, contact: rows[0].phone };
  }
  const rows = await supabaseRequest<Array<{ id: string; name: string; business_number: string | null; representative_name: string | null; contact_phone: string | null }>>(
    `product_suppliers?select=id,name,business_number,representative_name,contact_phone&company_id=eq.${enc(companyId)}&id=eq.${enc(input.supplierId || "")}&limit=1`,
  );
  if (!rows[0]) throw new Error("매입처를 선택해 주세요.");
  return { id: rows[0].id, name: rows[0].name, businessNumber: rows[0].business_number, representative: rows[0].representative_name, address: null, contact: rows[0].contact_phone };
}

function validateDraft(input: SaveBusinessDocumentInput) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.documentDate)) throw new Error("거래일을 확인해 주세요.");
  if (!input.lines.length) throw new Error("품목을 한 개 이상 추가해 주세요.");
  if (input.lines.length > 500) throw new Error("한 전표에는 품목을 최대 500개까지 저장할 수 있습니다.");
  input.lines.forEach((line, index) => {
    if (!line.productName.trim()) throw new Error(`${index + 1}번째 품목명을 입력해 주세요.`);
    if (!Number.isFinite(line.quantity) || line.quantity <= 0) throw new Error(`${index + 1}번째 수량을 확인해 주세요.`);
    if (!Number.isFinite(line.unitPrice) || line.unitPrice < 0) throw new Error(`${index + 1}번째 단가를 확인해 주세요.`);
  });
}

export function buildBusinessDocumentLineRows(
  lines: BusinessDocumentLineInput[],
): SaveDocumentRpcLine[] {
  return lines.map((line) => ({
    product_catalog_id: line.productCatalogId || null,
    supplier_product_id: line.supplierProductId || null,
    product_code: line.productCode?.trim() || null,
    product_name: line.productName.trim(),
    specification: line.specification?.trim() || null,
    unit: line.unit.trim() || "EA",
    tax_type: line.taxType,
    quantity: line.quantity,
    unit_price: Math.round(line.unitPrice),
    memo: line.memo?.trim() || null,
  }));
}

export function shouldRenumberDraftDocument(
  existing: Pick<BusinessDocumentDetail, "status" | "documentNumber"> | null,
  documentDate: string,
) {
  if (!existing || existing.status !== "draft") return false;
  const parts = existing.documentNumber.split("-");
  return parts.length < 3 || parts[1] !== documentDate.slice(0, 4);
}

export async function saveBusinessDocument(companyId: string, input: SaveBusinessDocumentInput, actor: ErpActor) {
  validateDraft(input);
  const partner = await getPartnerSnapshot(companyId, input);
  const existing = input.id ? await getBusinessDocument(companyId, input.id) : null;
  if (existing?.status === "cancelled") throw new Error("삭제된 전표는 수정할 수 없습니다.");
  if (existing && existing.documentType !== input.documentType) throw new Error("전표 유형은 변경할 수 없습니다.");
  let documentNumber = existing?.documentNumber;
  const shouldRenumber = shouldRenumberDraftDocument(existing, input.documentDate);
  if (!documentNumber || shouldRenumber) {
    documentNumber = await supabaseRpc<string>("next_erp_number", { p_company_id: companyId, p_sequence_kind: input.documentType, p_business_date: input.documentDate });
  }
  const totals = calculateErpTotals(input.lines.map((line) => ({ quantity: line.quantity, unitPrice: line.unitPrice, taxType: line.taxType })));
  const payload = {
    company_id: companyId, document_type: input.documentType, document_number: documentNumber, document_date: input.documentDate,
    customer_id: input.documentType.startsWith("sale") ? partner.id : null,
    supplier_id: input.documentType.startsWith("purchase") ? partner.id : null,
    original_document_id: input.originalDocumentId || null, partner_name_snapshot: partner.name,
    partner_business_number_snapshot: partner.businessNumber, partner_representative_snapshot: partner.representative,
    partner_address_snapshot: partner.address, partner_contact_snapshot: partner.contact, memo: input.memo?.trim() || null,
    taxable_supply_amount: totals.taxableSupplyAmount, exempt_supply_amount: totals.exemptSupplyAmount,
    tax_amount: totals.taxAmount, total_amount: totals.totalAmount, created_by_user_id: actor.userId || null, created_by_name: actor.name,
  };
  let documentId = existing?.id;
  if (documentId && shouldRenumber) {
    await supabaseRequest(
      `business_documents?company_id=eq.${enc(companyId)}&id=eq.${enc(documentId)}&status=eq.draft`,
      { method: "PATCH", body: JSON.stringify({ document_number: documentNumber }) },
    );
  }
  if (!documentId) {
    const rows = await supabaseRequest<Array<{ id: string }>>("business_documents", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(payload) });
    documentId = rows[0]?.id;
  }
  if (!documentId) throw new Error("전표를 저장하지 못했습니다.");
  const isNewDocument = !existing;
  const lineRows = buildBusinessDocumentLineRows(input.lines);
  try {
    await supabaseRpc("save_business_document", {
      p_company_id: companyId,
      p_document_id: documentId,
      p_partner_id: partner.id,
      p_document_date: input.documentDate,
      p_memo: input.memo?.trim() || null,
      p_lines: lineRows,
      p_actor_user_id: actor.userId || null,
      p_actor_name: actor.name,
      p_reason: input.reason?.trim() || null,
    });
  } catch (error) {
    if (isNewDocument) {
      try {
        await supabaseRequest(
          `business_documents?company_id=eq.${enc(companyId)}&id=eq.${enc(documentId)}&status=eq.draft`,
          { method: "DELETE" },
        );
      } catch (cleanupError) {
        const cause = error instanceof Error ? error.message : "알 수 없는 오류";
        const cleanup = cleanupError instanceof Error ? cleanupError.message : "알 수 없는 정리 오류";
        throw new Error(`전표 저장 실패 후 작성중 헤더를 정리하지 못했습니다. (${cause}; 정리: ${cleanup})`);
      }
    }
    throw new Error(`전표 품목 저장에 실패했습니다. 다시 저장해 주세요. (${error instanceof Error ? error.message : "알 수 없는 오류"})`);
  }
  return getBusinessDocument(companyId, documentId);
}

export async function deleteBusinessDocumentDraft(companyId: string, id: string) {
  const document = await getBusinessDocument(companyId, id);
  if (document.status !== "draft") throw new Error("작성중 전표만 삭제할 수 있습니다.");
  await supabaseRequest(
    `business_documents?company_id=eq.${enc(companyId)}&id=eq.${enc(id)}&status=eq.draft`,
    { method: "DELETE" },
  );
}

async function supabaseRpc<T>(name: string, body: Record<string, unknown>): Promise<T> {
  return supabaseRequest<T>(`rpc/${name}`, { method: "POST", body: JSON.stringify(body) });
}

export async function confirmBusinessDocument(companyId: string, id: string, actor: ErpActor) {
  try {
    await supabaseRpc("confirm_business_document", { p_company_id: companyId, p_document_id: id, p_actor_user_id: actor.userId || null, p_actor_name: actor.name });
    return getBusinessDocument(companyId, id);
  } catch (error) { throw new Error(toKoreanErpError(error)); }
}
export async function cancelBusinessDocument(companyId: string, id: string, reason: string, actor: ErpActor) {
  const document = await getBusinessDocument(companyId, id);
  if (document.sourceType === "order") throw new Error("주문 전표 삭제는 접수·전표 원자 취소 계약 적용 뒤 사용할 수 있습니다.");
  const returns = await supabaseRequest<Array<{ id: string }>>(
    `business_documents?select=id&company_id=eq.${enc(companyId)}&original_document_id=eq.${enc(id)}&status=eq.confirmed&limit=500`,
  );
  if (returns.length) throw new Error(`확정된 반품 전표 ${returns.length}건이 연결돼 있습니다. 반품 전표를 먼저 삭제해 주세요.`);
  const normalizedReason = reason.trim() || "삭제";
  try {
    await supabaseRpc("cancel_business_document", { p_company_id: companyId, p_document_id: id, p_actor_user_id: actor.userId || null, p_actor_name: actor.name, p_reason: normalizedReason });
    return getBusinessDocument(companyId, id);
  } catch (error) { throw new Error(toKoreanErpError(error)); }
}
export async function createReturnDraft(companyId: string, originalId: string, selections: ReturnSelection[], actor: ErpActor) {
  const original = await getBusinessDocument(companyId, originalId);
  if (original.status !== "confirmed" || !["sale", "purchase"].includes(original.documentType)) throw new Error("확정된 매출·매입 전표에서만 반품을 작성할 수 있습니다.");
  const returns = await supabaseRequest<Array<{ id: string }>>(
    `business_documents?select=id&company_id=eq.${enc(companyId)}&original_document_id=eq.${enc(originalId)}&status=eq.confirmed&limit=500`,
  );
  const returnedLines = returns.length
    ? await supabaseRequest<LineRow[]>(`business_document_lines?select=*&company_id=eq.${enc(companyId)}&document_id=in.(${returns.map((item) => item.id).join(",")})&limit=5000`).then((rows) => rows.map(mapLine))
    : [];
  return saveBusinessDocument(companyId, {
    documentType: original.documentType === "sale" ? "sale_return" : "purchase_return",
    documentDate: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date()),
    customerId: original.customerId, supplierId: original.supplierId, originalDocumentId: original.id,
    memo: `${original.documentNumber} 반품`, lines: selectReturnLines(remainingReturnLines(original.lines, returnedLines), selections),
  }, actor);
}

export async function moveBusinessDocumentLines(companyId: string, input: {
  documentId: string; lineIds: string[]; targetPartnerId: string; reason?: string;
}, actor: ErpActor) {
  if (!input.lineIds.length) throw new Error("이동할 품목을 선택해 주세요.");
  if (!input.targetPartnerId) throw new Error("이동할 거래처를 선택해 주세요.");
  try {
    const id = await supabaseRpc<string>("move_business_document_lines", {
      p_company_id: companyId,
      p_document_id: input.documentId,
      p_line_ids: input.lineIds,
      p_target_partner_id: input.targetPartnerId,
      p_actor_user_id: actor.userId || null,
      p_actor_name: actor.name,
      p_reason: input.reason?.trim() || null,
    });
    return getBusinessDocument(companyId, id);
  } catch (error) { throw new Error(toKoreanErpError(error)); }
}

export async function copyBusinessDocumentLines(companyId: string, input: {
  documentId: string; lineIds: string[]; targetDocumentType: "sale" | "purchase"; targetPartnerId: string;
}, actor: ErpActor) {
  if (!input.lineIds.length) throw new Error("복사할 품목을 선택해 주세요.");
  if (!input.targetPartnerId) throw new Error("복사할 거래처를 선택해 주세요.");
  try {
    const id = await supabaseRpc<string>("copy_business_document_lines", {
      p_company_id: companyId,
      p_document_id: input.documentId,
      p_line_ids: input.lineIds,
      p_target_document_type: input.targetDocumentType,
      p_target_partner_id: input.targetPartnerId,
      p_actor_user_id: actor.userId || null,
      p_actor_name: actor.name,
    });
    return getBusinessDocument(companyId, id);
  } catch (error) { throw new Error(toKoreanErpError(error)); }
}

export async function listErpOptions(companyId: string) {
  const [customers, suppliers, products, supplierProducts, effective] = await Promise.all([
    supabaseRequest<Array<{ id: string; customer_name: string }>>(`normalized_customers?select=id,customer_name&company_id=eq.${enc(companyId)}&order=customer_name&limit=5000`),
    supabaseRequest<Array<{ id: string; name: string }>>(`product_suppliers?select=id,name&company_id=eq.${enc(companyId)}&is_active=eq.true&order=name&limit=1000`),
    allRows<{ id: string; product_code: string | null; canonical_name: string | null; purchase_product_name: string; specification_value: string | null; specification_unit: string | null; sales_unit: string | null; tax_type: ErpTaxType | null; default_sales_price: number | null }>((path) => supabaseRequest(path), `product_catalog?select=id,product_code,canonical_name,purchase_product_name,specification_value,specification_unit,sales_unit,tax_type,default_sales_price&company_id=eq.${enc(companyId)}&is_active=eq.true&order=updated_at.desc,id`),
    allRows<{ id: string; supplier_id: string; raw_name: string; raw_spec: string | null; raw_unit: string | null; latest_cost: number | null; parsed_tax_type: ErpTaxType | null }>((path) => supabaseRequest(path), `supplier_products?select=id,supplier_id,raw_name,raw_spec,raw_unit,latest_cost,parsed_tax_type&company_id=eq.${enc(companyId)}&order=updated_at.desc,id`),
    // CC-30 E1: 매출 전표 기본 단가는 가격 관리의 판매가(단가표·주문과 같은 값). 못 읽으면 상품관리 판매가로.
    allRows<{ product_id: string; price: number | null }>((path) => supabaseRequest(path), `pricing_p0_effective?select=product_id,price&company_id=eq.${enc(companyId)}&order=product_id`).catch(() => []),
  ]);
  const effectivePrice = new Map(effective.filter((x) => x.price != null && Number(x.price) > 0).map((x) => [x.product_id, Number(x.price)]));
  const pricedProducts = products.map((x) => ({ ...x, default_sales_price: effectivePrice.get(x.id) ?? x.default_sales_price }));
  return { customers: customers.map((x) => ({ id: x.id, name: x.customer_name })), suppliers, products: pricedProducts, supplierProducts };
}

type PartnerLedgerRow = {
  id: string;
  entry_date: string;
  entry_type: string;
  amount: number;
  supply_amount: number;
  tax_amount: number;
  payment_method: string | null;
  memo: string | null;
  created_at: string;
  source_document_id: string | null;
  reverses_entry_id: string | null;
  payment_allocations?: Array<{ document_id: string; allocated_amount: number }>;
};

type PartnerLedgerCursor = Pick<PartnerLedgerRow, "id" | "entry_date" | "created_at">;

export async function* partnerLedgerPages<Row extends PartnerLedgerCursor>(select: string, filter: string) {
  const query = "partner_ledger_entries?select=" + select + "&" + filter + "&order=entry_date,created_at,id&limit=1000";
  let after = "";
  // PostgREST can return fewer rows than requested even when another page exists.
  while (true) {
    const page = await supabaseRequest<Row[]>(query + after);
    const last = page.at(-1);
    if (!last) return;
    const date = enc(last.entry_date);
    const created = enc(last.created_at);
    const cursor = "&or=(entry_date.gt." + date + ",and(entry_date.eq." + date + ",created_at.gt." + created
      + "),and(entry_date.eq." + date + ",created_at.eq." + created + ",id.gt." + enc(last.id) + "))";
    if (cursor === after) throw new Error("다음 원장 내역을 불러오지 못했습니다.");
    yield page;
    after = cursor;
  }
}

async function listPartnerLedgerEntries(filter: string, includeAllocations: boolean) {
  const allocations = includeAllocations
    ? ",payment_allocations:business_document_payment_allocations!business_document_payment_allocations_ledger_fk(document_id,allocated_amount)"
    : "";
  const select = "id,entry_date,entry_type,amount,supply_amount,tax_amount,payment_method,memo,created_at,source_document_id,reverses_entry_id" + allocations;
  const rows: PartnerLedgerRow[] = [];
  for await (const page of partnerLedgerPages<PartnerLedgerRow>(select, filter)) rows.push(...page);
  return rows;
}

async function getPartnerLedgerOpeningBalance(filter: string) {
  let balance = BigInt(0);
  for await (const page of partnerLedgerPages<PartnerLedgerCursor & { amount: string }>("id,entry_date,created_at,amount::text", filter)) {
    for (const row of page) balance += BigInt(row.amount);
  }
  const amount = Number(balance);
  if (!Number.isSafeInteger(amount)) throw new Error("기초잔액이 지원되는 금액 범위를 초과했습니다.");
  return amount;
}

export async function getPartnerLedger(companyId: string, input: { partnerType: "customer" | "supplier"; partnerId: string; dateFrom: string; dateTo: string }, includeAllocations = false) {
  const column = input.partnerType === "customer" ? "customer_id" : "supplier_id";
  const base = `company_id=eq.${enc(companyId)}&partner_type=eq.${input.partnerType}&${column}=eq.${enc(input.partnerId)}`;
  const [openingBalance, rows] = await Promise.all([
    getPartnerLedgerOpeningBalance(base + "&entry_date=lt." + enc(input.dateFrom)),
    listPartnerLedgerEntries(base + "&entry_date=gte." + enc(input.dateFrom) + "&entry_date=lte." + enc(input.dateTo), includeAllocations),
  ]);
  let runningBalance = openingBalance;
  const entries = rows.map((row) => {
    if (!Number.isSafeInteger(row.amount)) throw new Error("원장 금액이 지원되는 정수 범위를 벗어났습니다.");
    runningBalance += row.amount;
    if (!Number.isSafeInteger(runningBalance)) throw new Error("원장 잔액이 지원되는 정수 범위를 벗어났습니다.");
    return { ...row, runningBalance };
  });
  return { openingBalance, entries, closingBalance: runningBalance };
}

export async function listPartnerPaymentDocuments(companyId: string, partnerType: "customer" | "supplier", partnerId: string) {
  const column = partnerType === "customer" ? "customer_id" : "supplier_id";
  return supabaseRequest<Array<{ id: string; document_number: string; document_date: string; total_amount: number }>>(
    `business_documents?select=id,document_number,document_date,total_amount&company_id=eq.${enc(companyId)}&${column}=eq.${enc(partnerId)}&status=eq.confirmed&order=document_date.desc&limit=200`,
  );
}

export async function recordPartnerPayment(companyId: string, input: { partnerType: "customer" | "supplier"; partnerId: string; entryDate: string; amount: number; paymentMethod: "cash" | "bank" | "card"; memo?: string; idempotencyKey: string }, actor: ErpActor) {
  if (!Number.isFinite(input.amount) || input.amount <= 0) throw new Error("입금·지급 금액을 확인해 주세요.");
  const idempotencyKey = input.idempotencyKey?.trim();
  if (!idempotencyKey) throw new Error("입금·지급 재시도 키를 확인해 주세요.");
  return supabaseRpc("record_partner_payment_v2", { p_company_id: companyId, p_partner_type: input.partnerType, p_partner_id: input.partnerId, p_entry_date: input.entryDate, p_amount: Math.round(input.amount), p_payment_method: input.paymentMethod, p_idempotency_key: idempotencyKey, p_actor_user_id: actor.userId || null, p_actor_name: actor.name, p_memo: input.memo?.trim() || null, p_document_id: (input as { documentId?: string }).documentId || null });
}

export async function reversePartnerPayment(companyId: string, entryId: string, reason: string, idempotencyKey: string, actor: ErpActor) {
  if (!entryId || !reason.trim() || !idempotencyKey.trim()) throw new Error("취소할 입출금과 사유를 확인해 주세요.");
  return supabaseRpc("reverse_partner_payment_v1", { p_company_id: companyId, p_entry_id: entryId, p_reason: reason.trim(), p_idempotency_key: idempotencyKey.trim(), p_actor_user_id: actor.userId || null, p_actor_name: actor.name });
}

export function toKoreanErpError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || "");
  if (/return total exceeds/i.test(message)) return "반품 합계가 원전표의 남은 금액을 초과합니다.";
  if (/cancel the confirmed return/i.test(message)) return "확정된 반품 전표를 먼저 취소해 주세요.";
  if (/business_document_return_linked:(\d+)/i.test(message)) return `확정된 반품 전표 ${message.match(/business_document_return_linked:(\d+)/i)?.[1]}건이 연결돼 있습니다.`;
  if (/business_document_payment_linked:(\d+)/i.test(message)) return `수금·지급 ${message.match(/business_document_payment_linked:(\d+)/i)?.[1]}건이 연결돼 있습니다.`;
  if (/only draft documents/i.test(message)) return "작성중 전표만 확정할 수 있습니다.";
  if (/document number year/i.test(message)) return "거래일 연도와 전표번호 연도가 달라 재저장이 필요합니다.";
  if (/erp_document_transition|status change/i.test(message)) return "전표 상태는 확정·취소 버튼으로만 변경할 수 있습니다.";
  if (/same type and partner/i.test(message)) return "반품은 같은 거래처의 확정 원전표에서만 작성할 수 있습니다.";
  if (/tax invoiced/i.test(message)) return "세금계산서가 발행된 전표는 수정·이동·삭제할 수 없습니다. 반품 전표로 정정해 주세요.";
  if (/draft tax invoice/i.test(message)) return "세금계산서 초안에 포함된 전표입니다. 초안에서 제외한 뒤 수정해 주세요.";
  if (/another year/i.test(message)) return "발행 전표는 다른 연도로 거래일을 옮길 수 없습니다.";
  if (/return documents must stay/i.test(message)) return "반품 전표는 원전표 거래처에서만 처리할 수 있습니다.";
  if (/delete the confirmed return documents before moving/i.test(message)) return "반품 전표를 먼저 삭제해야 이동할 수 있습니다.";
  if (/below the confirmed returns/i.test(message)) return "확정된 반품 금액보다 낮게 수정할 수 없습니다.";
  if (/single partner/i.test(message)) return "세금계산서는 한 거래처의 전표만 묶을 수 있습니다.";
  if (/all lines selected/i.test(message)) return "전체 품목을 옮기려면 '거래처 이동'을 사용해 주세요.";
  if (/same as the current partner/i.test(message)) return "현재 거래처와 같은 거래처로는 옮길 수 없습니다.";
  if (/lines of return documents/i.test(message)) return "반품 전표의 품목은 이동할 수 없습니다.";
  if (/selected lines do not belong/i.test(message)) return "선택한 품목을 다시 확인해 주세요.";
  return message || "전표를 처리하지 못했습니다.";
}
