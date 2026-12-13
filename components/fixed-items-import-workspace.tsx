"use client";

import { useRef, useState } from "react";
import { ExcelHeaderMappingPreview } from "@/components/excel-mapping-preview";
import { ImportRowEditor } from "@/components/import-row-editor";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/state";
import type { ImportPreviewRow } from "@/domains/product/import-row-editor";
import type { UploadTemplateField } from "@/lib/sample-data";

const fields: readonly UploadTemplateField[] = [
  { key: "companyName", label: "회사명", required: true, aliases: ["회사", "유통사"] },
  { key: "customerName", label: "매장명", required: true, aliases: ["매장", "거래처명", "거래처"] },
  { key: "productCode", label: "상품코드", required: true, aliases: ["품목코드", "상품 번호"] },
  { key: "defaultQuantity", label: "기본 수량", required: false, aliases: ["수량", "기본수량"] },
];
const editorFields = fields.map(field => ({ key: field.key, label: field.label }));

type RawRow = Record<string, string>;
type Issue = { sourceRowNumber: number; message: string };
type StoreProgress = { id: string; name: string; itemCount: number };

export function FixedItemsImportWorkspace() {
  const input = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<RawRow[]>([]);
  const [fieldMap, setFieldMap] = useState<Record<string, string>>({});
  const [previewRows, setPreviewRows] = useState<ImportPreviewRow[]>([]);
  const [editedRows, setEditedRows] = useState<ImportPreviewRow[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [completedCustomerIds, setCompletedCustomerIds] = useState<string[]>([]);
  const [progress, setProgress] = useState<{ completed: StoreProgress[]; failed: StoreProgress | null; pending: StoreProgress[] } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const requiredReady = fields.filter(field => field.required).every(field => fieldMap[field.key]);

  async function readFile(file?: File) {
    if (!file) return;
    setMessage(""); setIssues([]); setPreviewRows([]); setEditedRows([]); setCompletedCustomerIds([]); setProgress(null);
    if (!/\.(xlsx?|csv)$/i.test(file.name) || file.size > 10 * 1024 * 1024) { setMessage("10MB 이하의 xls·xlsx·csv 파일을 선택해 주세요."); return; }
    try {
      const XLSX = await import("xlsx");
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[0]], { header: 1, defval: "", raw: false }) as unknown[][];
      const nextHeaders = (matrix[0] || []).map((value, index) => String(value).trim() || `빈 칸 ${index + 1}`);
      if (!nextHeaders.length || new Set(nextHeaders).size !== nextHeaders.length) throw new Error("첫 줄의 칸 이름은 비어 있거나 중복될 수 없습니다.");
      const nextRows = matrix.slice(1).filter(row => row.some(value => String(value).trim())).map(row => Object.fromEntries(nextHeaders.map((header, index) => [header, String(row[index] ?? "").trim()])));
      const nextMap = Object.fromEntries(fields.flatMap(field => {
        const terms = [field.label, ...(field.aliases || [])].map(normalize);
        const header = nextHeaders.find(item => terms.includes(normalize(item)));
        return header ? [[field.key, header]] : [];
      }));
      setFileName(file.name); setHeaders(nextHeaders); setRawRows(nextRows); setFieldMap(nextMap);
    } catch (error) { setMessage(error instanceof Error ? error.message : "파일을 읽지 못했습니다."); }
  }

  function openEditor() {
    if (!requiredReady) return;
    const rows = rawRows.map((row, index) => {
      const values = Object.fromEntries(fields.map(field => [field.key, row[fieldMap[field.key]] || ""]));
      return { id: `${fileName}:${index + 2}`, sourceRowNumber: index + 2, originalValues: values, values: { ...values } };
    });
    setPreviewRows(rows); setEditedRows(rows); setIssues([]); setMessage(""); setCompletedCustomerIds([]); setProgress(null);
  }

  async function save() {
    if (!editedRows.length || busy) return;
    setBusy(true); setIssues([]); setMessage("");
    try {
      const response = await fetch("/api/customer/fixed-items-import", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ completedCustomerIds, rows: editedRows.map(row => ({ sourceRowNumber: row.sourceRowNumber, ...row.values })) }) });
      const result = await response.json();
      setIssues(result.issues || []);
      setCompletedCustomerIds(result.completedCustomerIds || completedCustomerIds);
      setProgress(result.failedStore ? { completed: result.completedStores || [], failed: result.failedStore, pending: result.pendingStores || [] } : null);
      if (!response.ok) throw new Error(result.message || "저장하지 못했습니다.");
      setMessage(`${result.savedStores}개 매장 · ${result.savedItems}개 고정 품목을 저장했습니다.${result.skippedStores ? ` 앞서 완료한 ${result.skippedStores}개 매장은 다시 쓰지 않았습니다.` : ""}`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "저장하지 못했습니다."); }
    finally { setBusy(false); }
  }

  return <div className="space-y-4">
    <div className="maju-section-card p-4">
      <h1 className="text-xl font-black text-slate-950">매장 고정 품목 엑셀 업로드</h1>
      <p className="mt-1 text-sm text-slate-600">회사명·매장명·상품코드·기본 수량을 확인한 뒤 파일에 나온 매장의 고정 품목 목록을 교체합니다.</p>
      <input ref={input} className="sr-only" type="file" accept=".xls,.xlsx,.csv" onChange={event => { void readFile(event.target.files?.[0]); event.target.value = ""; }} />
      <Button className="mt-4 min-h-11" type="button" onClick={() => input.current?.click()}>엑셀 파일 선택</Button>
      {fileName ? <p className="mt-2 text-sm font-bold text-slate-700">{fileName} · {rawRows.length.toLocaleString()}행</p> : null}
    </div>
    {headers.length ? <ExcelHeaderMappingPreview fields={fields} fieldMap={fieldMap} headers={headers} onMap={setFieldMap} onRequestQualityReview={openEditor} rows={rawRows} /> : <EmptyState message="선택한 파일이 없습니다." description="xls·xlsx·csv 파일의 첫 줄을 칸 이름으로 사용합니다." />}
    {previewRows.length ? <><ImportRowEditor key={`${fileName}:${previewRows.length}`} fields={editorFields} initialRows={previewRows} onRowsChange={rows => { setEditedRows(rows); setCompletedCustomerIds([]); setProgress(null); }} /><Button className="min-h-11" disabled={busy} onClick={() => void save()} type="button">{busy ? "저장 중" : completedCustomerIds.length ? "실패·미시도 매장 다시 저장" : "고정 품목 저장"}</Button></> : null}
    {progress ? <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><p className="font-black">일부 매장만 저장됐습니다.</p><p className="mt-1">완료 {progress.completed.map(item => item.name).join(", ") || "없음"}</p><p>실패 {progress.failed?.name || "없음"}</p><p>미시도 {progress.pending.map(item => item.name).join(", ") || "없음"}</p></div> : null}
    {issues.length ? <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><p className="font-black">고칠 행 {new Set(issues.map(issue => issue.sourceRowNumber)).size}개</p><ul className="mt-2 list-disc pl-5">{issues.slice(0, 20).map((issue, index) => <li key={`${issue.sourceRowNumber}-${index}`}>{issue.sourceRowNumber ? `${issue.sourceRowNumber}행 · ` : ""}{issue.message}</li>)}</ul></div> : null}
    {message ? <p role="status" className="text-sm font-bold text-slate-700">{message}</p> : null}
  </div>;
}

function normalize(value: string) { return value.toLocaleLowerCase("ko").replace(/[\s_\-./()[\]{}]+/g, ""); }
