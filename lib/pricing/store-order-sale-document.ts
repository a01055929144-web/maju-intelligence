import { isId } from "@/domains/pricing/document";
import { erpOrderDocumentsEnabled } from "@/lib/erp-order-documents-feature";
import { supabaseRequest } from "@/lib/store";

type OrderDocumentStatus = "confirmed" | "failed";

export async function syncStoreOrderSaleDocument(
  companyId: string,
  result: Record<string, unknown>,
  actorUserId: string | null,
  actorName = "매장 온라인 주문",
): Promise<OrderDocumentStatus | undefined> {
  if (!erpOrderDocumentsEnabled(companyId)) return undefined;
  const { id, revision } = result;
  if (!isId(id) || typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1) {
    return "failed";
  }

  const actor = {
    p_company_id: companyId,
    p_order_id: id,
    p_actor_user_id: actorUserId,
    p_actor_name: actorName,
  };
  try {
    // Confirm is idempotent and can recover an order whose first document attempt failed.
    await supabaseRequest("rpc/confirm_order_sale_document", { method: "POST", body: JSON.stringify(actor) });
    if (revision > 1) {
      await supabaseRequest("rpc/revise_order_sale_document", {
        method: "POST",
        body: JSON.stringify({ ...actor, p_expected_order_revision: revision, p_reason: "매장 주문 수정" }),
      });
    }
    return "confirmed";
  } catch {
    // Keep the saved order acknowledgement intact and do not expose accounting errors to the link holder.
    return "failed";
  }
}

type ConfirmedSaleDocument = { source_id: string; source_key: string; customer_id: string; document_number: string };

export async function readConfirmedOrderSaleDocuments(companyId: string, orderIds: string[]) {
  if (!orderIds.length) return new Map<string, ConfirmedSaleDocument>();
  const rows = await supabaseRequest<ConfirmedSaleDocument[]>(
    `business_documents?company_id=eq.${encodeURIComponent(companyId)}&document_type=eq.sale&source_type=eq.order&status=eq.confirmed` +
    `&source_id=in.(${orderIds.map(encodeURIComponent).join(",")})&select=source_id,source_key,customer_id,document_number`,
  );
  return new Map(rows.filter(row => row.source_key === `order:${row.source_id}`).map(row => [row.source_id, row]));
}

export function receiveStoreOrderWithSaleDocument(companyId: string, orderId: string, revision: number,
  actor: { userId: string | null; name: string }) {
  return supabaseRequest<{ id: string; status: "received"; revision: number }>(
    "rpc/receive_store_order_with_sale_document", { method: "POST", body: JSON.stringify({
      p_company_id: companyId, p_order_id: orderId, p_expected_revision: revision,
      p_actor_user_id: actor.userId, p_actor_name: actor.name,
    }) },
  );
}

type OrderSaleDocumentReceipt = { status: "confirmed" | "disputed"; confirmedAt: string };
type OrderSaleDocument = {
  id: string;
  source_id: string;
  source_key: string;
  customer_id: string;
  document_number: string;
  revision: number;
  status: "draft" | "confirmed";
  receipt?: OrderSaleDocumentReceipt;
};

type OrderSaleDocumentReceiptRow = {
  document_id: string;
  revision: number;
  status: "confirmed" | "disputed";
  confirmed_at: string;
};

export async function readOrderSaleDocuments(companyId: string, orderIds: string[]) {
  if (!orderIds.length) return new Map<string, OrderSaleDocument>();
  const rows = await supabaseRequest<OrderSaleDocument[]>(
    `business_documents?company_id=eq.${encodeURIComponent(companyId)}&document_type=eq.sale&source_type=eq.order&status=in.(draft,confirmed)` +
    `&source_id=in.(${orderIds.map(encodeURIComponent).join(",")})&select=id,source_id,source_key,customer_id,document_number,revision,status`,
  );
  const linked = rows.filter(row => row.source_key === `order:${row.source_id}`);
  if (!linked.length) return new Map<string, OrderSaleDocument>();
  const receipts = await supabaseRequest<OrderSaleDocumentReceiptRow[]>(
    `business_document_receipts?company_id=eq.${encodeURIComponent(companyId)}` +
    `&document_id=in.(${linked.map(row => encodeURIComponent(row.id)).join(",")})` +
    `&select=document_id,revision,status,confirmed_at`,
  );
  const currentReceipts = new Map(receipts.map(receipt => [`${receipt.document_id}:${receipt.revision}`, receipt]));
  return new Map(linked.map(row => {
    const receipt = row.status === "confirmed" ? currentReceipts.get(`${row.id}:${row.revision}`) : undefined;
    return [row.source_id, receipt ? {
      ...row,
      receipt: { status: receipt.status, confirmedAt: receipt.confirmed_at },
    } : row];
  }));
}
