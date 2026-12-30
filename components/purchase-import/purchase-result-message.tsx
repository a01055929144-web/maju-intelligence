import { splitPurchaseResultMessage } from "../../domains/pricing/purchase-result-message";

/** 12/31 대표 "가독성 별로": 저장 결과를 요약 목록 + 이력만 저장한 행(이유별, 접힘)으로 보여 준다. */
export function PurchaseResultMessage({ message }: { message: string }) {
  const view = splitPurchaseResultMessage(message);
  if (view.summary.length <= 1 && !view.held.length) return <>{message}</>;
  const heldCount = view.held.reduce((sum, group) => sum + group.rows.length, 0);
  return <span className="block space-y-2">
    <span className="block font-semibold text-slate-900">{view.summary[0]}</span>
    {view.summary.length > 1 ? <ul className="list-disc space-y-0.5 pl-5 text-slate-700">{view.summary.slice(1).map(line => <li key={line}>{line}</li>)}</ul> : null}
    {heldCount ? <details className="rounded border border-slate-200 bg-white p-2">
      <summary className="cursor-pointer font-semibold text-slate-800">현재 매입가를 바꾸지 않고 이력만 저장 {heldCount}행</summary>
      <span className="mt-2 block space-y-2">{view.held.map(group => <span className="block" key={group.reason}>
        <span className="block text-xs font-semibold text-slate-600">{group.reason} · {group.rows.length}행</span>
        <span className="mt-1 grid gap-x-4 gap-y-0.5 text-slate-700 sm:grid-cols-2 lg:grid-cols-3">{group.rows.map(row => <span className="truncate" key={`${group.reason}-${row.row}`} title={row.name}>{row.row}행 · {row.name}</span>)}</span>
      </span>)}</span>
    </details> : null}
  </span>;
}
