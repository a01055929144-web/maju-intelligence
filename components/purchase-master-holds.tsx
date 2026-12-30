import { useRef, useState } from "react";
import type { PurchaseImportLine } from "@/domains/pricing/purchase-import";
import { Button } from "@/components/ui/button";

export function PurchaseMasterHolds({ lines, busy, register }: {
  lines: readonly PurchaseImportLine[];
  busy: boolean;
  register: (line: PurchaseImportLine, unit: string, taxType: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState<number>();
  const lock = useRef(false);
  return <section className="space-y-2 rounded-lg border p-3">
    <h3 className="font-bold">마스터 등록 필요 · {lines.length}행 보류</h3>
    <p className="text-sm">등록 후 목록을 다시 확인합니다. 연결된 행만 매입에 반영됩니다.</p>
    <ul className="max-h-72 divide-y overflow-y-auto">
      {lines.map(line => <li key={line.rowNumber} className="flex flex-wrap items-center gap-2 py-2 text-sm">
        <span className="mr-auto break-words">{line.rowNumber}행 · {line.rawName} {line.spec} {line.unit} {line.supplier}</span>
        {editing === line.rowNumber ? <form className="flex flex-wrap items-center gap-2" onSubmit={async event => {
          event.preventDefault();
          if (busy || lock.current) return;
          const data = new FormData(event.currentTarget);
          const unit = String(data.get("unit") ?? "").trim();
          if (!unit) return;
          lock.current = true;
          try {
            await register(line, unit, String(data.get("taxType")));
            setEditing(undefined);
          } finally { lock.current = false; }
        }}>
          <label>매입·판매 단위 <input className="h-11 w-20 rounded-md border px-2" name="unit" defaultValue={line.unit} required pattern=".*\S.*" /></label>
          <label>과세 구분 <select className="h-11 rounded-md border" name="taxType" defaultValue={line.taxType || ""} required>
            <option value="">선택</option><option value="taxable">과세</option><option value="exempt">면세</option>
          </select></label>
          <Button disabled={busy} type="submit">등록 후 다시 연결</Button>
          <Button disabled={busy} type="button" variant="ghost" onClick={() => setEditing(undefined)}>취소</Button>
        </form> : <Button type="button" variant="outline" disabled={busy || (line.quantity ?? 0) < 0}
          onClick={() => setEditing(line.rowNumber)}>{(line.quantity ?? 0) < 0 ? "반품 · 기존 상품 필요" : "마스터 등록"}</Button>}
      </li>)}
    </ul>
  </section>;
}
