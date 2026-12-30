"use client";

import { useCallback, useEffect, useState, type Ref } from "react";
import { kstDateKey } from "@/domains/shared/kst-date";
import type { FulfillmentLine } from "@/domains/order/fulfillment";
import { useConfirm } from "./ui/confirm-dialog";
import { Button } from "./ui/button";

type Row = { name: string; supplierProductId: string; quantity: string; unitPrice: string; unit: string };
type Loaded = {
  order?: { id: string; revision: number; status: string; order_date: string };
  lines: { supplier_product_id: string; quantity: number; unit_price: number; unit: string }[];
  choices: { id: string; catalog?: string; name: string; unit?: string; price?: number | null }[];
};

export function PurchaseOrderEditor({ paper, supplier, date, source }: { paper: Ref<HTMLDivElement>; supplier: string; date: string; source: FulfillmentLine[] }) {
  const { confirm, confirmDialog } = useConfirm();
  const [rows, setRows] = useState<Row[]>([]);
  const [header, setHeader] = useState(() => ({ id: crypto.randomUUID() as string, revision: 0, status: "draft", orderDate: kstDateKey(new Date()) }));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [off, setOff] = useState(false);
  const [skipped, setSkipped] = useState<number[]>([]);

  const request = useCallback(async (body: object) => {
    const response = await fetch("/api/purchase-orders", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ supplier, date, ...body }),
    });
    if (response.status === 404) { setOff(true); return; }
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "발주서를 확인해 주세요.");
    return result;
  }, [supplier, date]);

  useEffect(() => {
    let active = true;
    request({ action: "load" }).then((data: Loaded | undefined) => {
      if (!active || !data) return;
      if (data.order) {
        const { id, revision, status, order_date } = data.order;
        setHeader({ id, revision, status, orderDate: order_date });
        setRows(data.lines.map(line => ({
          name: data.choices.find(item => item.id === line.supplier_product_id)?.name || "품목 확인 필요",
          supplierProductId: line.supplier_product_id, quantity: String(line.quantity), unitPrice: String(line.unit_price), unit: line.unit,
        })));
        return;
      }
      const missing: number[] = [];
      const prepared = source.flatMap((line, index) => {
        const matches = data.choices.filter(item => item.catalog === line.productId && item.unit === line.unit && item.unit);
        if (matches.length !== 1) { missing.push(index + 1); return []; }
        const item = matches[0];
        return [{ name: item.name, supplierProductId: item.id, quantity: String(line.quantity), unitPrice: String(item.price ?? ""), unit: line.unit }];
      });
      setSkipped(missing);
      setRows(prepared);
    }).catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, [request, source]);

  if (off) return null;
  const locked = header.status !== "draft";
  const summary = [supplier + " 발주서 · 납품일 " + date, ...rows.map(row => row.name + " " + row.quantity + row.unit + " × " + row.unitPrice + "원")].join("\n");
  async function save(action: "save" | "confirm") {
    const invalid = rows.findIndex(row => !(Number(row.quantity) > 0) || !row.unitPrice.trim() || !(Number(row.unitPrice) >= 0));
    if (invalid >= 0) return setMessage((invalid + 1) + "행 수량과 단가를 확인하세요.");
    if (action === "confirm" && !(await confirm({ body: supplier + " 발주를 확정할까요? 확정 후에는 수정할 수 없습니다.", confirmLabel: "발주 확정", tone: "default" }))) return;
    setBusy(true);
    setMessage("");
    try {
      const lines = rows.map(({ supplierProductId, quantity, unitPrice, unit }) => ({ supplierProductId, quantity: Number(quantity), unitPrice: Number(unitPrice), unit }));
      const result = await request({ ...header, action, lines });
      if (!result) return;
      setHeader({ ...header, revision: result.revision, status: result.status });
      setMessage(action === "save" ? "발주서를 저장했습니다." : "발주를 확정했습니다. 발송은 직접 해 주세요.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "저장 실패"); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-lg border bg-white p-3" aria-label="발주서 편집">
    {confirmDialog}
    {rows.length > 0 && <div ref={paper} data-order-ready="true" className="hidden whitespace-pre-wrap bg-white p-4 text-slate-950 print:block">{summary}</div>}
    <div className="space-y-3 print:hidden">
    <h3 className="font-bold">{supplier} · {locked ? "확정 발주서" : "발주서 작성"}</h3>
    {skipped.length > 0 && <p className="text-amber-800">원본 {skipped.join(", ")}행은 상품 연결·단위 확인이 필요해 제외했습니다.</p>}
    {rows.map((row, index) => <div key={index} className="grid grid-cols-2 gap-2 md:grid-cols-3">
      <span className="col-span-2 md:col-span-1">{index + 1}. {row.name} ({row.unit})</span>
      {(["quantity", "unitPrice"] as const).map(field => <label key={field}>{field === "quantity" ? "수량" : "단가(원)"}
        <input className="maju-input block w-full min-w-0" type="number" step={field === "quantity" ? "0.001" : "0.01"} disabled={busy || locked} value={row[field]} onChange={event => setRows(rows.map((item, i) => i === index ? { ...item, [field]: event.target.value } : item))}/>
      </label>)}
    </div>)}
    {rows.length > 0 && <div className="flex flex-wrap gap-2 print:hidden">
      {!locked && <><Button disabled={busy} onClick={() => save("save")}>발주서 저장</Button><Button disabled={busy} onClick={() => save("confirm")}>발주 확정</Button></>}
      <Button variant="outline" onClick={() => navigator.clipboard.writeText(summary).then(() => setMessage("문자 내용을 복사했습니다."), () => setMessage("복사 권한을 확인하세요."))}>문자용 복사</Button>
    </div>}
    <p role="status">{message}</p>
    </div>
  </section>;
}
