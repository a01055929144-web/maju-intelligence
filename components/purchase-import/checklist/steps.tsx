import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { SummaryCards, type SummaryCard } from "@/components/purchase-import/checklist/summary-cards";
import { CheckRows, type CheckRow } from "@/components/purchase-import/checklist/checklist-panel";

const steps = ["파일", "열 확인", "확인할 것", "저장"];

export function StepHeader({ current, fileName, title }: { current: 3 | 4; fileName: string; title: string }) {
  return <div className="flex flex-wrap items-end justify-between gap-2">
    <div><p className="break-all text-sm text-slate-600">매입가 업로드{fileName ? ` · ${fileName}` : ""}</p><h2 className="text-xl font-bold">{title}</h2></div>
    <ol aria-label="단계" className="flex flex-wrap gap-2 text-xs font-medium">{steps.map((name, index) => <li aria-current={index + 1 === current ? "step" : undefined} className={`rounded-full px-3 py-1 ${index + 1 === current ? "bg-teal-700 text-white" : "bg-slate-200 text-slate-700"}`} key={name}>{index + 1} {name}</li>)}</ol>
  </div>;
}

export function SaveSummaryStep({ cards, mode, notes, children, pendingPrices = 0, saveDisabled, busy, onBack, onSave }: {
  cards: SummaryCard[];
  /** 저장 방식을 고를 수 있는 회사에서만 */
  mode?: { historyOnly: boolean; onChange: (historyOnly: boolean) => void };
  notes: Array<[string, string]>;
  children?: ReactNode;
  pendingPrices?: number;
  saveDisabled: boolean;
  busy: boolean;
  onBack: () => void;
  onSave: () => void;
}) {
  return <section aria-label="저장 요약" className="space-y-4">
    <SummaryCards cards={cards} />
    {mode ? <fieldset className="rounded-lg border border-slate-200 bg-white p-4 text-sm"><legend className="px-1 font-semibold">저장 방식</legend>
      <label className="flex min-h-11 flex-wrap items-center gap-2"><input checked={!mode.historyOnly} name="purchase-save-mode" onChange={() => mode.onChange(false)} type="radio" />현재 매입가 바꾸기<span className="text-slate-600">이력을 저장하고 현재 매입가·판매가를 바꿔요</span></label>
      <label className="flex min-h-11 flex-wrap items-center gap-2"><input checked={mode.historyOnly} name="purchase-save-mode" onChange={() => mode.onChange(true)} type="radio" />이력만 저장<span className="text-slate-600">지금 가격은 그대로 · 나중에 비교용</span></label>
    </fieldset> : null}
    <div className="space-y-1 rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">{notes.map(([label, text]) => <p key={label}><b className="text-slate-900">{label}</b> · {text}</p>)}</div>
    {children}
    <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
      <Button disabled={busy} onClick={onBack} type="button" variant="outline">다시 확인</Button>
      {pendingPrices > 0 && <span role="status">최저가 확인 전 {pendingPrices}건</span>}
      <Button disabled={saveDisabled} onClick={onSave} type="button">{busy ? "저장 중…" : "저장하기"}</Button>
    </div>
  </section>;
}

export function ResultStep({ cards, todos, restoreDisabled, onRestore, onNewFile, onClose }: { cards: SummaryCard[]; todos: CheckRow[]; restoreDisabled: boolean; onRestore: () => void; onNewFile: () => void; onClose: () => void }) {
  return <section aria-label="저장 결과" className="space-y-4">
    <h2 className="text-xl font-bold">저장했어요</h2>
    <SummaryCards cards={cards} className="grid-cols-2 md:grid-cols-4" />
    {todos.length ? <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4 text-sm"><p className="text-base font-semibold">다음 할 일</p><CheckRows rows={todos} /></div> : null}
    <div className="flex flex-wrap items-center gap-2">
      <Button className="mr-auto" disabled={restoreDisabled} onClick={onRestore} type="button" variant="danger">이번 저장 되돌리기</Button>
      <Button onClick={onClose} type="button" variant="outline">매입가 목록 보기</Button>
      <Button onClick={onNewFile} type="button">새 파일 올리기</Button>
    </div>
  </section>;
}
