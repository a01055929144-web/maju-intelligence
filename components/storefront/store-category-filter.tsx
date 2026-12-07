"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { buildFolderTree } from "@/domains/pricing/category-tree";
import { isUnder, splitCategory } from "@/domains/pricing/product-category";

export function storeCategoryMatches(path: string | undefined, selected: string) {
  if (selected === "전체") return true;
  if (selected === "미분류") return splitCategory(path ?? "").length === 0;
  return isUnder(path ?? "", selected);
}

export function StoreCategoryFilter({ categories, selected, onSelect }: {
  categories: readonly string[];
  selected: string;
  onSelect: (category: string) => void;
}) {
  const tree = buildFolderTree(categories);
  const roots = tree.filter((node) => node.depth === 0);
  const [expanded, setExpanded] = useState<string | null>(() => roots.find((node) => isUnder(selected, node.path))?.path ?? null);
  const uncategorized = categories.filter((path) => splitCategory(path).length === 0).length;

  return <div aria-label="품목 대분류" className="space-y-2 text-sm" role="group">
    <div className="flex gap-2 overflow-x-auto pb-1">
      <button aria-pressed={selected === "전체"} className={`min-h-11 shrink-0 rounded border px-3 ${selected === "전체" ? "border-blue-700 text-blue-700" : ""}`}
        onClick={() => onSelect("전체")} type="button">전체</button>
      {roots.map((root) => {
        const open = expanded === root.path;
        const descendants = tree.filter((node) => node.depth > 0 && isUnder(node.path, root.path));
        return <div className="shrink-0" key={root.path}>
          <button aria-expanded={descendants.length ? open : undefined} aria-label={root.name} aria-pressed={selected === root.path} className={`flex min-h-11 items-center gap-1 rounded border px-3 ${selected === root.path ? "border-blue-700 text-blue-700" : ""}`}
            onClick={() => { onSelect(root.path); if (descendants.length) setExpanded(current => current === root.path ? null : root.path); }} type="button">
            {root.name}<span className="text-xs text-slate-500">{root.count}</span>{descendants.length ? open ? <ChevronDown aria-hidden="true" className="h-4 w-4" /> : <ChevronRight aria-hidden="true" className="h-4 w-4" /> : null}
          </button>
        </div>;
      })}
      {uncategorized > 0 && <button aria-label="미분류" aria-pressed={selected === "미분류"} className={`min-h-11 shrink-0 rounded border px-3 ${selected === "미분류" ? "border-blue-700 text-blue-700" : ""}`}
        onClick={() => onSelect("미분류")} type="button">미분류 <span className="text-xs text-slate-500">{uncategorized}</span></button>}
    </div>
    {expanded && <div aria-label={`${splitCategory(expanded).at(-1)} 하위 분류`} className="flex flex-wrap gap-2 rounded border bg-slate-50 p-2" role="group">
      {tree.filter((node) => node.depth > 0 && isUnder(node.path, expanded)).map((node) => <button aria-label={node.name} aria-pressed={selected === node.path}
        className={`min-h-11 rounded border bg-white px-3 text-left ${selected === node.path ? "border-blue-700 text-blue-700" : ""}`} key={node.path}
        onClick={() => onSelect(node.path)} style={{ marginLeft: `${Math.max(0, node.depth - 1) * 8}px` }} type="button">
        {node.name} <span className="text-xs text-slate-500">{node.count}</span>
      </button>)}
    </div>}
  </div>;
}
