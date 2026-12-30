import { formatWon } from "@/domains/shared/money";
import { kstToday } from "@/domains/shared/kst-date";
import { allRows } from "@/lib/all-rows";
import { partnerLedgerPages, type BusinessDocumentType } from "@/lib/business-documents";
import { supabaseRequest } from "@/lib/store";

async function outstanding(scope: string, partner: "customer" | "supplier") {
  const balances = new Map<string, number>();
  type Entry = { id: string; created_at: string; entry_date: string; partner: string; amount: number };
  for await (const page of partnerLedgerPages<Entry>(
    `id,created_at,entry_date,partner:${partner}_id,amount`, `${scope}&partner_type=eq.${partner}`
  )) {
    for (const row of page) {
      const balance = (balances.get(row.partner) ?? 0) + Number(row.amount);
      if (!Number.isSafeInteger(balance)) throw new Error("원장 금액 범위 초과");
      balances.set(row.partner, balance);
    }
  }
  return Array.from(balances.values()).reduce((sum, value) => sum + Math.max(0, value), 0);
}

export async function ErpSummary({ companyId, preview }: { companyId: string; preview: boolean }) {
  const date = kstToday();
  const scope = "company_id=eq." + encodeURIComponent(companyId);
  const ledger = scope + "&entry_date=lte." + date;
  type Row = { document_type: BusinessDocumentType; total_amount: number };
  const [documents, customers, suppliers, inventory] = await Promise.allSettled([
    allRows<Row>(path => supabaseRequest(path), `business_documents?select=document_type,total_amount&${scope}&status=eq.confirmed&document_date=eq.${date}&order=id`),
    outstanding(ledger, "customer"),
    outstanding(ledger, "supplier"),
    allRows<{ inventory_value: number }>(path => supabaseRequest(path), `inventory_balances?select=inventory_value&${scope}&order=product_catalog_id`),
  ]);
  const total = (type: "purchase" | "sale") => documents.status === "fulfilled"
    ? documents.value.reduce((sum, row) => row.document_type === type ? sum + Number(row.total_amount) : sum, 0)
    : undefined;
  const cards = [
    ["오늘 매입", total("purchase"), "purchase"],
    ["오늘 매출", total("sale"), "sale"],
    ["미수금", customers.status === "fulfilled" ? customers.value : undefined, "customer"],
    ["미지급금", suppliers.status === "fulfilled" ? suppliers.value : undefined, "supplier"],
    ["재고금액", inventory.status === "fulfilled" ? inventory.value.reduce((sum, row) => sum + Number(row.inventory_value), 0) : undefined, "inventory"],
  ] as const;
  return <section className="mb-4 space-y-3">
    <h2 className="font-bold">ERP 요약 · {date}</h2>
    <p className="text-sm text-slate-600">매입·매출은 오늘 확정 전표 합계(반품 제외), 미수·미지급은 오늘까지 거래처별 양수 잔액, 재고는 현재 평가액입니다.</p>
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
      {cards.map(([label, amount, target]) => {
        const query = new URLSearchParams();
        if (preview) query.set("companyId", companyId);
        if (target !== "inventory") query.set("view", target);
        const path = target === "inventory" ? "inventory" : "documents";
        return <a key={target} className="rounded-lg border bg-white p-3 hover:border-slate-600" href={`/operations/${path}?${query}`}>
          <span className="text-sm text-slate-600">{label} →</span>
          <strong className="block break-all text-lg tabular-nums">{amount !== undefined && Number.isSafeInteger(Math.round(amount)) ? formatWon(Math.round(amount)) : "조회 불가"}</strong>
        </a>;
      })}
    </div>
  </section>;
}
