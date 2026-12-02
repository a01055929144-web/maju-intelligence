"use client";

/** 장바구니 줄마다 "요청 추가"(접힘) — 품목 요청사항 한 줄(50자). 저장은 주문을 낸 직후 서버가 한다(CC29-05). */
export function LineRequestField({ name, value, disabled, onChange }: { name: string; value: string; disabled?: boolean; onChange: (next: string) => void }) {
  return (
    <details className="mt-1" open={value ? true : undefined}>
      <summary className="min-h-8 cursor-pointer text-xs font-semibold text-slate-600 underline">{value ? "요청 수정" : "요청 추가"}</summary>
      <input
        aria-label={`${name} 품목 요청사항`}
        className="mt-1 w-full rounded border px-2 py-1 text-sm"
        disabled={disabled}
        maxLength={50}
        onChange={(event) => onChange(event.target.value)}
        placeholder="예: 작은 것으로, 문 앞에 두세요 (50자)"
        value={value}
      />
    </details>
  );
}
