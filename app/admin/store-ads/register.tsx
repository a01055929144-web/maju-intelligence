"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { Region } from "@/lib/store-ads";
import type { AdCommand } from "@/lib/store-ads";

export function RegisterBenefit({ groups }: { groups: Region[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const field = (name: string) => String(data.get(name) ?? "").trim();
    const start = new Date(field("start") + "T00:00:00+09:00");
    const end = new Date(field("end") + "T00:00:00+09:00");
    if (!(end >= start)) return setNotice("종료일은 시작일과 같거나 뒤여야 합니다.");
    end.setUTCDate(end.getUTCDate() + 1);
    setBusy(true);
    try {
      const response = await fetch("/api/admin/store-ads", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "register", benefit: {
        region_group_id: field("group"), title: field("title"), partner_label: field("partner"),
        starts_at: start.toISOString(), ends_at: end.toISOString(), unit_fee_krw: Number(field("fee")),
      } } satisfies AdCommand),
      });
      if (!response.ok) throw new Error("관리자 요청 실패");
      form.reset();
      setNotice("등록했습니다. 승인 전까지 매장에 표시되지 않습니다.");
      router.refresh();
    } catch { setNotice("등록하지 못했습니다. 지역과 입력값을 확인해 주세요."); }
    finally { setBusy(false); }
  }
  const input = "block min-h-11 w-full min-w-0 rounded-md border border-slate-300 bg-white px-3";
  return <section className="space-y-3">
    <h2 className="text-base font-semibold">혜택 등록</h2>
    <form className="grid gap-3 sm:grid-cols-3" onSubmit={save}>
      <label>지역 묶음<select className={input} name="group" required defaultValue="">
        <option value="">묶음 선택</option>
        {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
      </select></label>
      <label>제휴사<input className={input} required name="partner" maxLength={80} /></label>
      <label>혜택 이름<input className={input} required name="title" maxLength={80} /></label>
      <label>시작일<input className={input} name="start" type="date" required /></label>
      <label>종료일(당일 포함)<input className={input} name="end" type="date" required /></label>
      <label>상담 한 건당 금액(원)<input className={input} type="number" name="fee" min={0} max={2147483647} step={1} required /></label>
      <Button type="submit" disabled={busy || !groups.length}>승인 대기로 등록</Button>
    </form>
    <p role="status">{notice}</p>
  </section>;
}
