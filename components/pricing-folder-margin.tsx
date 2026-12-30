"use client";
import { useState } from "react";
import type { PriceItem, PriceState } from "@/domains/pricing/price-rules";
import type { PricingBulkCommand, PricingCommand } from "@/application/pricing/manage-price-sheets";
import { folderMarginRule, folderMarginTarget, rawPathsInFolder } from "@/domains/pricing/margin-tree";
import { fetchAllPriceItems } from "@/lib/pricing/fetch-all-price-items";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";

// CC-18: 폴더에 마진 한 번에. "하위 분류까지 같이 적용"(기본 켬)은 기존 분류 연결(category 명령)을 하위 경로마다 반복한다.
// 폴더 전용 마진 그룹("폴더 <경로>")을 만들거나 다시 쓰고, 그 분류들을 연결한 뒤 판매가를 다시 계산한다.
export function PricingFolderMargin({ companyId, folder, items, state, busy, send, onBusy, onMessage, onError }: {
  companyId: string; folder: string; items: readonly PriceItem[]; state: PriceState; busy: boolean;
  send: (command?: PricingCommand | PricingBulkCommand) => Promise<PriceState>;
  onBusy: (value: boolean) => void; onMessage: (value: string) => void; onError: (value: string) => void;
}) {
  const { confirm, confirmDialog } = useConfirm();
  const [editedMargin, setEditedMargin] = useState<string | null>(null);
  const [withChildren, setWithChildren] = useState(true);
  const saved = folderMarginRule(state, rawPathsInFolder(items, state.categories, folder, withChildren));
  const margin = editedMargin ?? (saved.group ? String(saved.group.margin) : "");
  const rounding = saved.group?.rounding ?? state.defaultRounding;
  async function apply() {
    const rate = Number(margin);
    if (!margin.trim() || !Number.isFinite(rate) || rate < 0 || rate > 1000 || Math.abs(rate * 100 - Math.round(rate * 100)) > 1e-8) { onError("마진율은 0~1000%(소수 둘째 자리까지)로 입력해 주세요."); return; }
    onBusy(true); onError(""); onMessage("");
    try {
      const all = await fetchAllPriceItems(companyId);
      const paths = rawPathsInFolder(all, state.categories, folder, withChildren);
      if (!paths.length) throw new Error("이 폴더에 적용할 분류가 없습니다.");
      const { name, group: own } = folderMarginTarget(state, all, paths, folder);
      const unit = folderMarginRule(state, paths).group?.rounding ?? state.defaultRounding;
      const conflicts = paths.filter((path) => {
        const group = state.groups.find((g) => g.id === state.categories.find((link) => link.category === path)?.groupId);
        return group && group.id !== own?.id && (group.margin !== rate || group.rounding !== unit);
      });
      if (conflicts.length && !(await confirm({ title: "기존 마진 덮어쓰기", body: `${conflicts.length}개 분류에 기존 판매가 규칙이 있습니다. 마진 ${rate}%, ${unit}원 올림으로 바꿀까요?\n(상품 개별 마진·직접 단가가 있는 상품은 그대로입니다.)`, confirmLabel: "덮어쓰기", tone: "default" }))) return;
      const before = new Set(state.groups.map((g) => g.id));
      let latest = await send({ action: "group", ...(own ? { id: own.id } : {}), name, margin: rate, rounding: unit });
      const groupId = own?.id ?? latest.groups.find((g) => !before.has(g.id) && g.name === name)?.id;
      if (!groupId) throw new Error("폴더 마진 그룹의 저장 결과를 확인하지 못했습니다. 새로고침 후 다시 시도해 주세요.");
      for (const path of paths) {
        if (latest.categories.some((link) => link.category === path && link.groupId === groupId)) continue;
        latest = await send({ action: "category", category: path, groupId });
        if (!latest.categories.some(link => link.category === path && link.groupId === groupId)) {
          throw new Error("분류 연결을 확인하지 못했습니다. 같은 값으로 다시 저장해 주세요.");
        }
      }
      const deferred = unit === 50 && latest.pendingCount > 0;
      if (!deferred && latest.pendingCount > 0) await send({ action: "recalculate" });
      setEditedMargin(null);
      onMessage(`이 회사의 ${paths.length}개 분류에 마진 ${rate}%를 저장했습니다. ${deferred ? "판매가 변경 대기에서 지금 반영을 눌러 주세요." : "새 매입가에도 같은 규칙을 사용합니다."}`);
    } catch (e) { onError(e instanceof Error ? e.message : "마진을 적용하지 못했습니다. 이미 적용된 분류는 유지되니 같은 값으로 다시 눌러 이어서 적용하세요."); }
    finally { onBusy(false); }
  }
  return <form aria-label="폴더 마진 적용" className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2" onSubmit={(e) => { e.preventDefault(); void apply(); }}>
    {confirmDialog}
    <div className="w-full text-sm" role="status">
      {saved.mixed ? "선택 범위에 여러 판매가 규칙이 있습니다." : saved.group
        ? `회사에 저장된 마진 ${saved.group.margin}% · ${saved.group.rounding}원 올림`
        : `회사 기본 마진 ${state.defaultMargin}% · ${state.defaultRounding}원 올림`}
      <p>같은 분류의 새 매입가에 적용합니다. 직접 단가와 상품별 설정이 우선합니다.</p>
    </div>
    <label className="text-sm font-bold">폴더 마진(%)
      <input aria-label="폴더 마진율" disabled={busy} className="mt-1 block h-10 w-28 rounded-md border border-slate-300 bg-white px-2 text-right text-sm font-normal" inputMode="decimal" onChange={(e) => setEditedMargin(e.target.value)} placeholder="예: 15" value={margin} />
    </label>
    <label className="flex min-h-[44px] items-center gap-2 text-sm font-bold"><input checked={withChildren} disabled={busy} onChange={(e) => { setWithChildren(e.target.checked); setEditedMargin(null); }} type="checkbox" />하위 분류까지 같이 적용</label>
    <Button disabled={busy || !margin.trim()} type="submit">{rounding === 50 ? "회사 규칙 저장 · 판매가 반영 대기" : "회사 규칙 저장 및 판매가 반영"}</Button>
  </form>;
}
