"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import type { ProductSupplierProduct, ProductSupplierSummary } from "@/lib/product-suppliers";

type Row = ProductSupplierProduct & { supplierName: string };
type Choice = { id: string; name: string; matchId?: string; updatedAt?: string };
const status = (row: Row) => row.match?.status === "confirmed" ? "확정" : row.match ? "자동 연결" : "미연결";

export function SupplierMatchReview({ companyId, products, suppliers, initialOpen }: {
  companyId: string; initialOpen: boolean; products: ProductSupplierProduct[]; suppliers: ProductSupplierSummary[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(initialOpen);
  const [pendingOnly, setPendingOnly] = useState(true);
  const [selected, setSelected] = useState<Row>();
  const [message, setMessage] = useState("");
  const [refreshing, startTransition] = useTransition();
  const rows = useMemo(() => {
    const names = new Map(suppliers.map(supplier => [supplier.id, supplier.name]));
    return products.map(product => ({ ...product, supplierName: names.get(product.supplierId) || "매입처 미확인" }));
  }, [products, suppliers]);
  const pending = useMemo(() => rows.filter(row => row.match?.status !== "confirmed"), [rows]);
  const columns: CommonTableColumn<Row>[] = [
    { key: "supplier", label: "매입처", value: row => row.supplierName, sortable: true },
    { key: "name", label: "매입 상품", value: row => row.rawName, sortable: true },
    { key: "spec", label: "규격·단위", value: row => [row.rawSpec, row.rawUnit].filter(Boolean).join(" · ") || "-" },
    { key: "status", label: "연결 상태", value: status },
    { key: "master", label: "마스터 상품", value: row => row.matchedCatalogName || "-" },
    { key: "review", label: "연결 관리", value: row => row.candidates?.length || 0, render: row =>
      <Button type="button" size="sm" variant="outline" disabled={refreshing} onClick={() => { setSelected(row); setMessage(""); }}>
        {row.match ? "연결 확인" : row.candidates?.length ? `후보 ${row.candidates.length}개` : "상품 찾기"}
      </Button> },
  ];

  return <section className="space-y-3" aria-label="매입처 상품 연결 관리">
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "상품 연결 접기" : "상품 연결 관리"} · 확인 필요 {pending.length.toLocaleString()}건
      </Button>
      {open && <Button type="button" variant="ghost" aria-pressed={!pendingOnly} onClick={() => setPendingOnly(!pendingOnly)}>
        {pendingOnly ? "확정 포함 전체 보기" : "확인 필요만 보기"}
      </Button>}
      {message && <span role="status" className="text-sm font-semibold">{message}</span>}
    </div>
    {open && <CommonDataTable phoneCards="compact" columns={columns} emptyMessage={pendingOnly ? "확인할 연결이 없습니다." : "매입 상품이 없습니다."}
      filename="매입처-상품-연결.csv" rowKey={row => row.id} rows={pendingOnly ? pending : rows}
      selectable={false} settingsKey="supplier-product-review" />}
    {selected && <MatchEditor key={selected.id} row={selected} companyId={companyId} close={() => setSelected(undefined)}
      saved={note => { setSelected(undefined); setMessage(note); startTransition(() => router.refresh()); }} />}
  </section>;
}

function MatchEditor({ row, companyId, close, saved }: {
  row: Row; companyId: string; close: () => void; saved: (note: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Choice[]>();
  const [choice, setChoice] = useState<Choice>();
  const [disconnect, setDisconnect] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const endpoint = `/api/product-suppliers/${encodeURIComponent(row.id)}/matches?${new URLSearchParams({ companyId })}`;
  const current = row.match && row.matchedCatalogId ? {
    id: row.matchedCatalogId, name: row.matchedCatalogName || row.matchedCatalogId,
    matchId: row.match.id, updatedAt: row.match.updatedAt,
  } : undefined;

  async function search() {
    if (!query.trim() || busy) return;
    setBusy(true); setError(""); setChoice(undefined);
    try {
      const response = await fetch(endpoint + "&q=" + encodeURIComponent(query.trim()), { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "상품을 찾지 못했습니다.");
      setResults(data.products);
    } catch (e) { setError(e instanceof Error ? e.message : "검색을 다시 시도해 주세요."); }
    finally { setBusy(false); }
  }

  async function submit() {
    const target = current || choice;
    if (!target || busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(endpoint, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: disconnect ? "disconnect" : "confirm", productId: target.id,
          expectedMatchId: target.matchId ?? null, expectedUpdatedAt: target.updatedAt ?? null }),
      });
      if (!response.ok) throw new Error((await response.json()).message || "연결을 저장하지 못했습니다.");
      saved(`${row.rawName} · ${target.name} 연결 ${disconnect ? "해제" : "확정"} 완료`);
    } catch (e) { setError(e instanceof Error ? e.message : "연결 상태를 확인해 주세요."); }
    finally { setBusy(false); }
  }

  return <Dialog fullScreenOnMobile title="매입처 상품 연결" onClose={() => { if (!busy) close(); }}>
    <div className="space-y-4 text-sm">
      <p>{row.supplierName} · {row.rawName} {row.rawSpec} {row.rawUnit}</p>
      {current ? <>
        <p className="font-semibold">{status(row)} · {current.name}</p>
        {disconnect ? <p>이 상품의 연결을 끊을까요? 기존 전표와 원가는 유지됩니다. 다시 연결하려면 후보를 선택해 주세요.</p>
          : <Button type="button" variant="outline" disabled={busy} onClick={() => { setChoice(undefined); setDisconnect(true); }}>연결 끊기</Button>}
      </> : <>
        <div className="flex gap-2">
          <input className="maju-input min-w-0 flex-1" aria-label="마스터 상품명 또는 코드" placeholder="마스터 상품명 또는 코드" maxLength={80}
            value={query} disabled={busy} onChange={e => { setQuery(e.target.value); setChoice(undefined); setResults(undefined); }}
            onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); void search(); } }} />
          <Button type="button" variant="outline" disabled={!query.trim() || busy} onClick={() => void search()}>검색</Button>
        </div>
        <fieldset disabled={busy} className="max-h-72 divide-y overflow-auto">
          <legend className="font-semibold">{results ? "검색 결과 · 최대 20개" : "연결 후보"}</legend>
          {(results ?? row.candidates ?? []).map(item => <label key={item.id} className="flex min-h-11 cursor-pointer items-center gap-2 py-2">
            <input type="radio" name="master" checked={choice?.id === item.id} onChange={() => setChoice(item)} />
            {item.name}
          </label>)}
          {!(results ?? row.candidates)?.length && <p className="py-2">{results ? "일치하는 상품이 없습니다." : "후보가 없습니다. 상품명이나 코드로 검색해 주세요."}</p>}
        </fieldset>
      </>}
      {error && <p role="alert" className="text-rose-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={close}>취소</Button>
        {disconnect ? <Button type="button" variant="danger" disabled={busy} onClick={() => void submit()}>연결 끊기 확인</Button>
          : row.match?.status !== "confirmed" && <Button type="button" disabled={busy || (!current && !choice)} onClick={() => void submit()}>연결 확정</Button>}
      </div>
    </div>
  </Dialog>;
}
