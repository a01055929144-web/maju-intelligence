"use client";

import { CommonDataTable } from "@/components/common-data-table";
import type { Offer } from "@/lib/store-ads";

type Metric = Offer & { impression: number; click: number; consultation: number; amount: number };
type Contact = { time: string; benefit: string; store: string; phone: string };

export function SettlementRows({ rows, contacts }: { rows: Metric[]; contacts: Contact[] }) {
  return <>
    <CommonDataTable settingsKey="admin-benefit-settlement" rows={rows} rowKey={r => r.id} phoneCards columns={[
      { key: "title", label: "혜택", mobileTitle: true, value: r => r.title },
      { key: "partner", label: "제휴사", value: r => r.partner_label },
      { key: "impression", label: "노출", value: r => r.impression, align: "right" },
      { key: "click", label: "누름", value: r => r.click, align: "right" },
      { key: "consultation", label: "상담 수", value: r => r.consultation, align: "right", total: true },
      { key: "fee", label: "건당 금액(원)", value: r => r.unit_fee_krw, align: "right" },
      { key: "amount", label: "정산액(원)", value: r => r.amount, align: "right", total: true },
    ]} />
    <h3 className="text-base font-semibold">상담 목록</h3>
    <ul className="divide-y divide-slate-200">
      {contacts.map((c, i) => <li key={i} className="grid gap-2 py-3 sm:grid-cols-4">
        <time dateTime={c.time}>{new Date(c.time).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}</time>
        <span>{c.benefit}</span><span>{c.store}</span><span>{c.phone}</span>
      </li>)}
    </ul>
    {!contacts.length && <p>기간 내 상담이 없습니다.</p>}
  </>;
}
