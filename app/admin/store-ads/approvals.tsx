"use client";

import { useState } from "react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { CommonDataTable } from "@/components/common-data-table";
import type { Offer, Region } from "@/lib/store-ads";
import type { AdCommand } from "@/lib/store-ads";

const day = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium" });

export function Approvals({ offers, groups }: { offers: Offer[]; groups: Region[] }) {
  const { confirm, confirmDialog } = useConfirm();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const names = new Map(groups.map(group => [group.id, group.name]));
  async function change(offer: Offer) {
    if (busy) return;
    if (!(await confirm({
      title: offer.enabled ? "혜택 끄기" : "혜택 승인",
      body: offer.enabled ? "이 혜택을 끌까요?" : "승인하면 해당 기간에 매장에 표시됩니다. 승인할까요?",
      confirmLabel: offer.enabled ? "끄기" : "승인", tone: "default",
    }))) return;
    setBusy(true);
    try {
      const response = await fetch("/api/admin/store-ads", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: offer.enabled ? "disable" : "approve", id: offer.id } satisfies AdCommand),
      });
      if (!response.ok) throw new Error("관리자 요청 실패");
      setMessage(offer.enabled ? "혜택을 껐습니다." : "승인했습니다.");
    } catch { setMessage("기간이나 승인 상태가 바뀌었을 수 있습니다. 목록을 확인해 주세요."); }
    finally { router.refresh(); setBusy(false); }
  }
  return <section className="space-y-3">
    <h2 className="text-base font-semibold">승인 관리</h2>
    {confirmDialog}
    <p role="status">{message}</p>
    <CommonDataTable rows={offers} rowKey={o => o.id} settingsKey="admin-store-benefits" phoneCards columns={[
      { key: "title", label: "혜택", value: o => o.title, mobileTitle: true },
      { key: "partner", label: "제휴사", value: o => o.partner_label },
      { key: "group", label: "지역 묶음", value: o => names.get(o.region_group_id) },
      { key: "period", label: "기간", value: o => day.format(new Date(o.starts_at)) + " ~ " + day.format(new Date(Date.parse(o.ends_at) - 1)) },
      { key: "fee", label: "상담당 금액(원)", value: o => o.unit_fee_krw, align: "right" },
      { key: "state", label: "승인 상태", value: o => o.enabled ? "승인" : o.approved_at ? "꺼짐" : "승인 대기" },
      { key: "change", label: "관리", value: () => "", exportable: false, render: o =>
        o.approved_at && !o.enabled ? null : <Button variant="outline" disabled={busy} onClick={() => void change(o)}>
          {o.enabled ? "끄기" : "승인"}</Button> },
    ]} />
  </section>;
}
