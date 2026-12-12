import { cn } from "@/lib/utils";

// MAJU 로고는 이 파일 한 곳에서만 그린다(docs/design/DESIGN_SYSTEM.md 5절).
// 공식 로고 이미지가 생기면 이 파일만 바꾼다.

type MajuLogoProps = {
  /** sm 36px(메뉴) · md 44px(로그인·바깥 화면) */
  size?: "sm" | "md";
  /** default 주색 · admin MAJU 관리자 보라 */
  tone?: "default" | "admin";
  /** 글자 로고(MAJU)를 옆에 붙일지. 문자열이면 그 이름(예: "MAJU 관리자") */
  wordmark?: boolean | string;
  /** 글자 로고 아래 작은 설명 */
  caption?: string;
  /** 어두운 바탕(왼쪽 메뉴) 위인지 */
  onDark?: boolean;
  className?: string;
};

const markSize = { sm: "h-9 w-9 text-sm", md: "h-11 w-11 text-base" } as const;
const markTone = { default: "bg-teal-700 text-white", admin: "bg-violet-300 text-violet-950" } as const;

export function MajuLogoMark({ size = "sm", tone = "default", className }: Pick<MajuLogoProps, "size" | "tone" | "className">) {
  return (
    <span aria-hidden="true" className={cn("flex shrink-0 items-center justify-center rounded-lg font-bold", markSize[size], markTone[tone], className)}>
      M
    </span>
  );
}

export function MajuLogo({ size = "sm", tone = "default", wordmark = true, caption, onDark = false, className }: MajuLogoProps) {
  const name = typeof wordmark === "string" ? wordmark : "MAJU";
  return (
    <span className={cn("flex min-w-0 items-center gap-3", className)}>
      <MajuLogoMark size={size} tone={tone} />
      {wordmark ? (
        <span className="min-w-0">
          <span className={cn("block truncate font-bold", size === "md" ? "text-base" : "text-sm", onDark ? "text-white" : "text-slate-900")}>{name}</span>
          {caption ? <span className={cn("block truncate text-xs font-medium", onDark ? "text-white/60" : "text-slate-500")}>{caption}</span> : null}
        </span>
      ) : (
        <span className="sr-only">{name}</span>
      )}
    </span>
  );
}
