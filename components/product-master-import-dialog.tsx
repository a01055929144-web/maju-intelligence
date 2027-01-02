"use client";

import { useId, useState } from "react";
import { parseErpMaster, type ErpMasterPlan, type ErpMasterReview, type ErpMasterRow } from "../domains/product/erp-master";
import { CommonDataTable, type CommonTableColumn } from "./common-data-table";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Notice } from "./ui/notice";

const count = (value: number) => value.toLocaleString("ko-KR");

/** ERP 품목등록 파일로 품목코드를 맞춘다. 파일을 고르면 미리보기만 하고, 확인한 뒤 저장한다. */
export function ProductMasterImportDialog({ companyId, onClose, onSaved }: { companyId: string; onClose: () => void; onSaved: (message: string, created: number) => void }) {
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<ErpMasterRow[]>([]);
  const [plan, setPlan] = useState<(ErpMasterPlan & { owners?: { id: string; code: string; name: string }[] }) | null>(null);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function send(body: object) {
    const response = await fetch("/api/product-catalog/master", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId, ...body }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || "품목 마스터를 처리하지 못했습니다. 다시 시도해 주세요.");
    return result;
  }
  async function run(label: string, work: () => Promise<void>) {
    setBusy(label); setError("");
    try { await work(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "처리하지 못했습니다. 다시 시도해 주세요."); }
    finally { setBusy(""); }
  }
  const read = (file: File) => run("파일을 확인하는 중입니다.", async () => {
    if (file.size > 5_000_000) throw new Error("5MB 이하 파일을 선택해 주세요.");
    const XLSX = await import("xlsx");
    const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
    const parsed = parseErpMaster(XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[0]], { header: 1, defval: "", raw: false }));
    const next = await send({ action: "preview", rows: parsed }) as ErpMasterPlan;
    setRows(parsed); setFileName(file.name); setPicks({}); setPlan(next);
  });
  const save = () => run("저장하는 중입니다.", async () => {
    // 고른 코드까지 반영한 결과를 다시 받아 그 개수로 저장한다.
    const latest = await send({ action: "preview", rows, picks }) as ErpMasterPlan;
    const result = await send({ action: "apply", rows, picks, fileName, expected: { matched: latest.matched.length, create: latest.create.length } }) as { updated: number; created: number };
    onSaved(result.updated || result.created
      ? `품목코드·기본 구매처·과세 정보 ${count(result.updated)}개 반영, 숨김 ${count(result.created)}개 등록.${latest.review.length ? ` 확인이 필요한 ${count(latest.review.length)}개는 바꾸지 않았습니다.` : ""}`
      : "이미 모두 반영된 파일입니다. 바뀐 상품이 없습니다.", result.created);
  });

  const codes = new Map(rows.map((row) => [row.code, row]));
  const chosen = Object.values(picks).filter(Boolean);
  const badPick = chosen.find((code, index) => !codes.has(code) || chosen.indexOf(code) !== index);
  const usedCodesId = useId();
  const owners = new Map(plan?.owners?.map(item => [item.code, item]));
  const source = plan?.review.find(row => owners.has(picks[row.productId]));
  const target = source && owners.get(picks[source.productId]);
  const merge = () => run("상품을 합치는 중입니다.", async () => {
    if (!source || !target) return;
    await send({ action: "merge", rows, sourceId: source.productId, sourceName: source.name, targetId: target.id, targetName: target.name, code: target.code });
    setPicks({}); setPlan(null);
    onSaved(`${source.name}을(를) ${target.name}의 별칭으로 저장했습니다. 나머지를 반영하려면 파일을 다시 선택해 주세요.`, 0);
  });
  const columns: CommonTableColumn<ErpMasterReview>[] = [
    { key: "name", label: "상품관리 상품", mobileTitle: true, wrap: true, value: (row) => row.unit ? `${row.name} · ${row.unit}` : row.name, searchable: true },
    { key: "reason", label: "확인할 점", wrap: true, value: (row) => row.reason },
    { key: "code", label: "품목코드", width: 280, sortable: false, value: (row) => picks[row.productId] || "", render: (row) => {
      const change = (code: string) => setPicks((current) => ({ ...current, [row.productId]: code }));
      return row.candidates.length
        ? <select aria-label={`${row.name} 품목코드`} className="maju-input w-full" disabled={Boolean(busy)} onChange={(event) => change(event.target.value)} value={picks[row.productId] || ""}>
            <option value="">나중에 정하기</option>
            {row.candidates.map((item) => <option key={item.code} value={item.code}>{`${item.code} · ${item.sourceName}`}</option>)}
            {plan?.owners?.length ? <optgroup label="사용 중인 코드">
              {plan.owners.map(item => <option key={item.code} value={item.code}>{item.code} · {item.name}</option>)}
            </optgroup> : null}
          </select>
        : <><input list={plan?.owners?.length ? usedCodesId : undefined} aria-label={`${row.name} 품목코드 직접 입력`} className="maju-input w-full" disabled={Boolean(busy)} onChange={(event) => change(event.target.value.trim())} placeholder="품목코드 직접 입력" value={picks[row.productId] || ""} />
            {picks[row.productId] ? <span className="mt-1 block text-xs text-slate-600">{codes.get(picks[row.productId])?.sourceName || "파일에 없는 코드입니다."}</span> : null}</>;
    } },
  ];
  const changed = plan?.matched.filter((item) => item.changed).length || 0;

  return (
    <Dialog fullScreenOnMobile onClose={() => { if (!busy) onClose(); }} size="lg" title="ERP 품목등록 파일로 품목코드 맞추기">
      <div aria-busy={Boolean(busy)} className="mt-4 space-y-4 text-sm">
        <p className="leading-6 text-slate-600">상품 마스터 전용입니다. ERP에서 내려받은 품목등록 파일의 품목코드·품목명·규격·구매처와 과세구분을 읽습니다. 기존 과세값이 있으면 유지합니다. 매입가와 매입 이력은 바꾸지 않습니다.</p>
        <label className="block space-y-2 font-semibold">
          <span>품목등록 파일</span>
          <input accept=".xls,.xlsx,.csv" className="block w-full min-w-0" disabled={Boolean(busy)} onChange={(event) => { const file = event.target.files?.[0]; if (file) void read(file); event.target.value = ""; }} type="file" />
        </label>
        {busy ? <p role="status">{busy}</p> : null}
        {error ? <Notice kind="error">{error}</Notice> : null}
        {plan ? <>
          <p className="break-all font-semibold">{fileName} · {count(rows.length)}개</p>
          <dl className="grid grid-cols-3 gap-3">
            {[["코드·구매처 반영", changed], ["숨김으로 새로 등록", plan.create.length], ["확인 필요", plan.review.length]].map(([label, value]) =>
              <div className="rounded-lg border border-slate-200 p-3" key={label}><dt className="text-xs text-slate-600">{label}</dt><dd className="mt-1 text-lg font-bold">{count(Number(value))}</dd></div>)}
          </dl>
          <p className="leading-6 text-slate-600">한 번 저장한 ERP 품목코드는 바꿀 수 없습니다. 숨김 상품은 규격에 단위가 없으면 EA로 등록하고, 매입가 업로드에 처음 나오면 판매중으로 바뀝니다.</p>
          {plan.review.length ? <section aria-label="확인이 필요한 상품" className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">확인이 필요한 상품</h3>
              <a className="text-sm font-semibold text-teal-800 underline" target="_blank" rel="noopener noreferrer"
                href={`/purchasing/suppliers?review=matches${companyId ? `&companyId=${encodeURIComponent(companyId)}` : ""}`}>
                매입처 상품 연결 관리 (새 창)
              </a>
            </div>
            <p className="text-slate-600">매입처 상품을 연결하면 저장 전에 파일을 다시 대조합니다. 품목코드는 아래에서 직접 선택할 수 있습니다.</p>
            <p className="text-slate-600">고르지 않은 상품과 그 후보 코드는 이번에 바꾸지 않습니다.</p>
            {plan?.owners?.length ? <datalist id={usedCodesId}>
              {plan.owners.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
            </datalist> : null}
            <CommonDataTable<ErpMasterReview> columns={columns} phoneCards rowKey={(row) => row.productId} rows={plan.review} selectable={false} settingsKey="product-master-review" />
          </section> : null}
        </> : null}
        {source && target && !badPick ? <div role="status" className="space-y-2">
          <p className="break-all">‘{source.name}’을 숨기고 ‘{target.name}’({target.code})의 별칭으로 남깁니다. 과거 거래는 유지됩니다. 한 건만 즉시 반영되며 업로드 되돌리기로 취소할 수 없습니다.</p>
          <Button disabled={Boolean(busy)} onClick={() => void merge()} type="button">이 코드로 합치기</Button>
        </div> : null}
        {badPick ? <Notice kind="error">{codes.has(badPick) ? `품목코드 ${badPick}를 두 상품에 골랐습니다. 하나만 남겨 주세요.` : `품목코드 ${badPick}가 파일에 없습니다.`}</Notice> : null}
        <div className="flex justify-end gap-2">
          <Button disabled={Boolean(busy)} onClick={onClose} type="button" variant="outline">취소</Button>
          <Button disabled={!plan || Boolean(source) || Boolean(busy) || Boolean(badPick)} onClick={() => void save()} type="button">확인하고 저장</Button>
        </div>
      </div>
    </Dialog>
  );
}
