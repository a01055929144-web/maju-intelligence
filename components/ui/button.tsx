import * as React from "react";
import { cn } from "@/lib/utils";

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "outline" | "ghost" | "accent" | "danger" | "kakao" | "link";
  size?: "default" | "sm" | "lg" | "touch" | "icon" | "inline";
};

const variants = {
  default: "bg-teal-700 text-white shadow-none hover:bg-teal-800",
  outline: "border border-slate-300/80 bg-white text-slate-800 shadow-none hover:border-slate-400 hover:bg-slate-50 aria-pressed:border-teal-600 aria-pressed:bg-teal-50 aria-pressed:text-teal-800 aria-[current=true]:border-teal-600 aria-[current=true]:bg-teal-50 aria-[current=true]:text-teal-800",
  ghost: "text-slate-700 hover:bg-slate-100 hover:text-slate-950",
  accent: "border border-teal-200 bg-teal-50 text-teal-800 shadow-none hover:border-teal-300 hover:bg-teal-100",
  danger: "border border-rose-200 bg-white text-rose-700 shadow-none hover:border-rose-300 hover:bg-rose-50",
  // 카카오 로그인·공유 전용(카카오 규정색)
  kakao: "bg-kakao text-kakao-ink shadow-none hover:bg-kakao/90",
  // 글자 속 링크처럼 보이는 동작(더 보기·되돌리기 등). 크기는 보통 size="inline"
  link: "bg-transparent font-semibold text-teal-700 shadow-none underline-offset-2 hover:underline"
};

// 높이 규칙(docs/design/DESIGN_SYSTEM.md 3절): 휴대폰 44px · PC(640px 이상) 40px.
// sm은 표·도구줄 안(PC 36px), lg는 휴대폰 화면 아래 주 버튼·점주 로그인처럼 꼭 눌러야 하는 버튼(화면 축소와 상관없이 실제 48px 이상).
const sizes = {
  default: "h-11 px-4 text-sm sm:h-10",
  sm: "h-11 px-3 text-sm sm:h-9",
  lg: "h-12 min-h-[48px] px-5 text-base",
  // 점주·기사 화면: 화면 폭·축소와 상관없이 실제 44px(누르기 쉬운 크기)
  touch: "min-h-[44px] px-4 text-sm",
  // 글자 줄 안에 들어가는 링크형 버튼(높이·여백 없음)
  inline: "h-auto min-h-0 p-0 text-sm",
  icon: "h-11 w-11 sm:h-9 sm:w-9"
};

const base = "inline-flex items-center justify-center gap-2 rounded-md font-semibold transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/30 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50";

/** 링크(<Link>)를 버튼 모양으로 보여 줄 때 — 공용 버튼과 같은 모양. */
export function buttonClass({ variant = "default", size = "default", className }: { variant?: ButtonProps["variant"]; size?: ButtonProps["size"]; className?: string } = {}) {
  return cn(base, variants[variant ?? "default"], sizes[size ?? "default"], className);
}

export function Button({ className, variant = "default", size = "default", ...props }: ButtonProps) {
  return <button className={buttonClass({ variant, size, className })} {...props} />;
}
