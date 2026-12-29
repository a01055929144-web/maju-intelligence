"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { buildFolderTree, type FolderNode } from "@/domains/pricing/category-tree";
import { isUnder, splitCategory } from "@/domains/pricing/product-category";
import { StoreChip } from "@/components/ui/store/store-button";

export function storeCategoryMatches(path: string | undefined, selected: string) {
  if (selected === "전체") return true;
  if (selected === "미분류") return splitCategory(path ?? "").length === 0 || path?.trim() === "미분류";
  return isUnder(path ?? "", selected);
}

/** 12/15 매장 휴대폰: 맨 위 분류 = 뱃지 한 줄(옆으로 밀기). 분류가 하나뿐이면 그 아래 단계를 뱃지로 올린다.
 * 뱃지를 누르면 그 아래 세부 분류가 접이식 한 줄로 열린다("○○ 전체" + 세부). "미분류"는 맨 끝. */
export function StoreCategoryFilter({ categories, selected, onSelect }: {
  categories: readonly string[];
  selected: string;
  onSelect: (category: string) => void;
}) {
  const known = categories.filter((path) => splitCategory(path).length > 0 && path.trim() !== "미분류");
  const uncategorized = categories.length - known.length;
  const tree = buildFolderTree(known);
  const topLevel = tree.filter((node) => node.depth === 0);
  const childrenOf = (parent: FolderNode) => tree.filter((node) => node.depth === parent.depth + 1 && isUnder(node.path, parent.path));
  // 분류가 하나(예: 전부 "공산품 > …")면 그 아래 단계를 맨 위 뱃지로.
  const roots = topLevel.length === 1 && childrenOf(topLevel[0]).length > 1 ? childrenOf(topLevel[0]) : topLevel;
  const openRoot = roots.find((node) => selected === node.path || isUnder(selected, node.path)) ?? null;
  const [collapsed, setCollapsed] = useState(false);
  const subs = openRoot ? childrenOf(openRoot) : [];

  return <div aria-label="품목 대분류" className="space-y-2 text-sm" role="group">
    <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <StoreChip aria-pressed={selected === "전체"} className="gap-1 whitespace-nowrap" selected={selected === "전체"} onClick={() => onSelect("전체")} type="button">전체</StoreChip>
      {roots.map((root) => {
        const active = openRoot?.path === root.path;
        const hasSubs = childrenOf(root).length > 0;
        return <StoreChip aria-expanded={hasSubs ? active && !collapsed : undefined} aria-label={root.name} aria-pressed={active} className="gap-1 whitespace-nowrap" key={root.path} selected={active}
          onClick={() => { if (active && hasSubs) { setCollapsed((value) => !value); return; } setCollapsed(false); onSelect(root.path); }} type="button">
          {root.name}<span className="text-[13px]">{root.count}</span>
          {hasSubs ? active && !collapsed ? <ChevronDown aria-hidden="true" className="h-4 w-4" /> : <ChevronRight aria-hidden="true" className="h-4 w-4" /> : null}
        </StoreChip>;
      })}
      {uncategorized > 0 && <StoreChip aria-label="미분류" aria-pressed={selected === "미분류"} className="gap-1 whitespace-nowrap" selected={selected === "미분류"}
        onClick={() => onSelect("미분류")} type="button">미분류 <span className="text-[13px]">{uncategorized}</span></StoreChip>}
    </div>
    {openRoot && subs.length > 0 && !collapsed ? <div aria-label={`${openRoot.name} 세부 분류`} className="-mx-1 flex gap-2 overflow-x-auto rounded-lg bg-slate-50 p-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group">
      <StoreChip aria-pressed={selected === openRoot.path} className="gap-1 whitespace-nowrap" selected={selected === openRoot.path} onClick={() => onSelect(openRoot.path)} type="button">{openRoot.name} 전체</StoreChip>
      {subs.map((node) => <StoreChip aria-label={node.name} aria-pressed={selected === node.path || isUnder(selected, node.path)} className="gap-1 whitespace-nowrap" key={node.path}
        selected={selected === node.path || isUnder(selected, node.path)} onClick={() => onSelect(node.path)} type="button">
        {node.name} <span className="text-[13px]">{node.count}</span>
      </StoreChip>)}
    </div> : null}
  </div>;
}
