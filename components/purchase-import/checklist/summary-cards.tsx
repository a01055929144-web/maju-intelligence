export type SummaryCard = { label: string; value: string; note?: string; strong?: boolean };

/** 4·5단계와 휴대폰이 함께 쓰는 숫자 칸. */
export function SummaryCards({ cards, className = "grid-cols-2 md:grid-cols-5" }: { cards: SummaryCard[]; className?: string }) {
  return <dl className={`grid gap-2 ${className}`}>{cards.map((card) => <div className={`rounded-lg border bg-white p-3 ${card.strong ? "border-teal-700" : "border-slate-200"}`} key={card.label}>
    <dt className="text-xs font-medium text-slate-600">{card.label}</dt>
    <dd className="mt-1 text-xl font-bold tabular-nums">{card.value}</dd>
    {card.note ? <dd className="text-xs text-slate-600">{card.note}</dd> : null}
  </div>)}</dl>;
}
