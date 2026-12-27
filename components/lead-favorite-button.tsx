"use client";

import { Loader2, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MAJU_STATUS_COLORS } from "@/lib/design/colors";

/** ★ 즐겨찾기 리드 지도 마커 색(호박색). ★ 버튼과 같은 뜻 — 주요 세일즈 팔로업. */
export const LEAD_FAVORITE_MARKER_COLOR = MAJU_STATUS_COLORS.warning.solid;

/**
 * 12/25 대표: ★는 상호명 바로 왼쪽. compact는 표·지도 목록용 — 테두리 없이 별만. 누르는 칸은 PC·휴대폰 모두
 * 44×44이고, 음수 여백으로 행 높이는 늘리지 않는다.
 */
export function LeadFavoriteButton({ busy, compact = false, leadName, onToggle, starred }: {
  busy: boolean;
  compact?: boolean;
  leadName: string;
  onToggle: () => void;
  starred: boolean;
}) {
  const shape = compact
    ? `relative z-10 -mx-1.5 -my-2.5 h-11 min-h-[44px] w-11 min-w-[44px] ${starred ? "text-amber-500" : "text-slate-300 hover:text-amber-500"}`
    : `h-[44px] min-h-[44px] w-[44px] min-w-[44px] border ${starred ? "border-amber-300 bg-amber-50 text-amber-600" : "border-slate-200 text-slate-400 hover:border-amber-200 hover:bg-amber-50 hover:text-amber-600"}`;
  return (
    <button
      aria-label={`${leadName} ${starred ? "즐겨찾기 해제" : "즐겨찾기"}`}
      aria-pressed={starred}
      className={`grid shrink-0 place-items-center rounded-md transition disabled:opacity-50 ${shape}`}
      disabled={busy}
      onClick={(event) => { event.stopPropagation(); onToggle(); }}
      title={starred ? "즐겨찾기 해제" : "회사 즐겨찾기에 추가"}
      type="button"
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Star className={`h-4 w-4 ${starred ? "fill-current" : ""}`} />}
    </button>
  );
}

export function LeadFavoriteFilter({ active, count, error, onChange, onRetry, status }: {
  active: boolean;
  count: number;
  error: string;
  onChange: () => void;
  onRetry: () => void;
  status: "disabled" | "error" | "forbidden" | "loading" | "ready";
}) {
  if (status === "disabled") return null;
  if (status === "forbidden") return <span className="text-xs font-bold text-slate-400" role="status">즐겨찾기 권한 없음</span>;
  if (status === "error") return (
    <span className="flex items-center gap-1.5 text-xs font-bold text-rose-700" role="alert">
      {error || "즐겨찾기를 불러오지 못했습니다."}
      <Button className="border-rose-200" variant="outline" onClick={onRetry} type="button">다시 시도</Button>
    </span>
  );
  return (
    <button
      aria-label={status === "loading" ? "★ 불러오는 중" : `★ 리드만 보기 (${count.toLocaleString()})`}
      aria-pressed={active}
      className={`inline-flex min-h-[44px] items-center gap-1 rounded-md border px-3 text-xs font-black tabular-nums transition disabled:opacity-50 ${active ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 bg-white text-slate-600 hover:bg-amber-50"}`}
      disabled={status === "loading"}
      onClick={onChange}
      title="★ 리드만 보기"
      type="button"
    >
      <Star aria-hidden="true" className={`h-4 w-4 ${active || count ? "fill-amber-400 text-amber-500" : "text-slate-400"}`} />
      {status === "loading" ? "…" : count.toLocaleString()}
    </button>
  );
}
