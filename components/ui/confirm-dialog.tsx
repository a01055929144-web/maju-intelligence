"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

// CC-47-4 확인 창. 지도 파일의 지역 ConfirmDialog를 승격했다(문구·버튼·바깥 누르기 취소 그대로, Esc 취소 + 포커스 가둠 추가).
// 예전 window.confirm()은 브라우저가 "대화상자 더 표시 안 함"을 붙이면 조용히 false만 돌려줘 삭제 버튼이 반응 없는 것처럼 보였다(2026-08-24 배송담당자 삭제) → 화면 안에서 직접 그린다.
// tone: "danger"(되돌릴 수 없는 삭제·병합 — 빨간 확인 버튼) | "default"(단순 확인 — 브랜드색).
export type ConfirmTone = "danger" | "default";

export function ConfirmDialog({
  cancelLabel = "취소",
  confirmLabel = "확인",
  message,
  onCancel,
  onConfirm,
  title,
  tone = "danger"
}: {
  readonly cancelLabel?: string;
  readonly confirmLabel?: string;
  /** 무엇이 지워지는지 / 무슨 일이 일어나는지(줄바꿈 유지). */
  readonly message: ReactNode;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
  readonly title?: string;
  readonly tone?: ConfirmTone;
}) {
  return (
    <Dialog ariaLabel="확인" hideClose initialFocus="[data-confirm-cancel]" onClose={onCancel} size="sm" title={title}>
      <p className={`whitespace-pre-line text-sm font-bold leading-6 text-slate-700 ${title ? "mt-2" : ""}`}>{message}</p>
      <div className="mt-4 flex justify-end gap-2">
        <Button data-confirm-cancel="" onClick={onCancel} size="sm" type="button" variant="outline">
          {cancelLabel}
        </Button>
        <Button className={tone === "danger" ? "bg-rose-600 hover:bg-rose-700" : undefined} onClick={onConfirm} size="sm" type="button">
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}

export type ConfirmOptions = {
  readonly title?: string;
  /** 무엇이 지워지는지 적는다(예: `"1호차" 배송차를 삭제합니다. 거래처 3곳은 미배정이 됩니다.`). */
  readonly body: ReactNode;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly tone?: ConfirmTone;
};

/**
 * `const { confirm, confirmDialog } = useConfirm();` → 화면 어딘가에 `{confirmDialog}`를 그리고
 * `if (!(await confirm({ body: "…를 삭제합니다.", confirmLabel: "삭제" }))) return;`
 * 취소·Esc·바깥 누르기는 false. 이미 열려 있는데 또 부르면 앞의 것은 false로 닫힌다. 화면이 사라져도 false.
 */
export function useConfirm() {
  const [pending, setPending] = useState<ConfirmOptions | null>(null);
  const resolveRef = useRef<((value: boolean) => void) | null>(null);
  const settle = useCallback((value: boolean) => {
    resolveRef.current?.(value);
    resolveRef.current = null;
    setPending(null);
  }, []);
  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => {
    resolveRef.current?.(false);
    resolveRef.current = resolve;
    setPending(options);
  }), []);
  useEffect(() => () => resolveRef.current?.(false), []);
  const confirmDialog = pending ? (
    <ConfirmDialog cancelLabel={pending.cancelLabel} confirmLabel={pending.confirmLabel ?? (pending.tone === "default" ? "확인" : "삭제")} message={pending.body} onCancel={() => settle(false)} onConfirm={() => settle(true)} title={pending.title} tone={pending.tone} />
  ) : null;
  return { confirm, confirmDialog };
}

export type PromptOptions = {
  readonly title: string;
  /** 입력 칸 위 설명(선택). */
  readonly body?: ReactNode;
  /** 입력 칸 이름(화면 읽기·시험에서 찾는 이름). */
  readonly label: string;
  readonly defaultValue?: string;
  readonly placeholder?: string;
  /** true면 빈 값으로는 확인을 누를 수 없다. */
  readonly required?: boolean;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
};

function PromptDialog({ options, onCancel, onConfirm }: { readonly options: PromptOptions; readonly onCancel: () => void; readonly onConfirm: (value: string) => void }) {
  const [value, setValue] = useState(options.defaultValue ?? "");
  const blocked = Boolean(options.required && !value.trim());
  return (
    <Dialog ariaLabel={options.title} initialFocus="[data-prompt-input]" onClose={onCancel} size="sm" title={options.title}>
      <form onSubmit={(event) => { event.preventDefault(); if (!blocked) onConfirm(value); }}>
        {options.body ? <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-700">{options.body}</p> : null}
        <label className="mt-3 grid gap-1 text-sm font-bold text-slate-700">
          {options.label}
          <input aria-label={options.label} className="maju-input" data-prompt-input="" onChange={(event) => setValue(event.target.value)} placeholder={options.placeholder} value={value} />
        </label>
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={onCancel} size="sm" type="button" variant="outline">{options.cancelLabel ?? "취소"}</Button>
          <Button disabled={blocked} size="sm" type="submit">{options.confirmLabel ?? "확인"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

/**
 * window.prompt() 대신 화면 안 입력 창. `const { prompt, promptDialog } = usePrompt();` → `{promptDialog}`를 그리고
 * `const reason = await prompt({ title: "취소 사유", label: "사유", required: true }); if (reason === null) return;`
 * 취소·Esc·바깥 누르기는 null. 값은 앞뒤 공백을 뺀다.
 */
export function usePrompt() {
  const [pending, setPending] = useState<PromptOptions | null>(null);
  const resolveRef = useRef<((value: string | null) => void) | null>(null);
  const settle = useCallback((value: string | null) => {
    resolveRef.current?.(value);
    resolveRef.current = null;
    setPending(null);
  }, []);
  const prompt = useCallback((options: PromptOptions) => new Promise<string | null>((resolve) => {
    resolveRef.current?.(null);
    resolveRef.current = resolve;
    setPending(options);
  }), []);
  useEffect(() => () => resolveRef.current?.(null), []);
  const promptDialog = pending ? <PromptDialog key={pending.title + (pending.defaultValue ?? "")} onCancel={() => settle(null)} onConfirm={(value) => settle(value.trim())} options={pending} /> : null;
  return { prompt, promptDialog };
}
