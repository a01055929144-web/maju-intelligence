import { Pencil, Trash2 } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * 12/26 대표 결정: 자주 쓰는 동작은 글자 대신 공통 아이콘 — 수정 = 연필(Pencil), 삭제 = 쓰레기통(Trash2).
 * 무엇을 고치는지·지우는지는 label에 적는다(화면 읽기·마우스를 올렸을 때 보임). 크기는 공용 icon 버튼(PC 36 · 휴대폰 44).
 */
const ICONS = { delete: Trash2, edit: Pencil } as const;

export function IconActionButton({
  action,
  className,
  label,
  ...props
}: Omit<ButtonProps, "children" | "size" | "variant"> & { action: keyof typeof ICONS; label: string }) {
  const Icon = ICONS[action];
  return (
    <Button
      aria-label={label}
      className={cn(action === "delete" ? "text-rose-700 hover:bg-rose-50 hover:text-rose-800" : "text-slate-600", className)}
      size="icon"
      title={label}
      type="button"
      variant="ghost"
      {...props}
    >
      <Icon aria-hidden="true" className="h-4 w-4" />
    </Button>
  );
}
