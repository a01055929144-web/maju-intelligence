"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { Region } from "@/lib/store-ads";
import type { BenefitMember, UnlinkedBenefit } from "./benefit-members";
import { savePartnerBenefit } from "./save-benefit";

export function RegisterBenefit({ groups, members, unlinked }: {
  groups: Region[]; members: BenefitMember[]; unlinked: UnlinkedBenefit[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [existing, setExisting] = useState("");
  const [memberId, setMemberId] = useState("");
  const current = unlinked.find(item => item.id === existing);
  const member = members.find(item => item.id === memberId);
  const available = groups.filter(group => member?.groupIds.includes(group.id) &&
    (!current || current.region_group_id === group.id));
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !member || !available.length) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    try {
      const error = await savePartnerBenefit(data);
      if (error) return setNotice(error);
      form.reset();
      setExisting("");
      setMemberId("");
      setNotice(current ? "기존 혜택을 참여사에 연결했습니다." : "등록했습니다. 승인 전에는 노출되지 않습니다.");
      router.refresh();
    } catch { setNotice("저장할 수 없습니다. 참여 상태와 지역을 확인해 주세요."); }
    finally { setBusy(false); }
  }

  const input = "block min-h-11 w-full min-w-0 rounded-md border border-slate-300 bg-white px-3";
  return <section className="space-y-3">
    <h2 className="text-base font-semibold">혜택 등록</h2>
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={save}>
      {unlinked.length > 0 && <label className="min-w-0 sm:col-span-2"><Badge>미연결</Badge> 기존 혜택
        <select className={input} aria-label="기존 혜택" name="existing" value={existing} onChange={event => {
          setExisting(event.target.value); setMemberId(""); setNotice("");
        }}>
          <option value="">새 혜택 등록</option>
          {unlinked.map(item => <option key={item.id} value={item.id}>{item.title} · {item.partner_label}</option>)}
        </select>
      </label>}
      <label className="min-w-0">참여사
        <select className={input} aria-label="참여사" name="member" required value={memberId} onChange={event => {
          setMemberId(event.target.value); setNotice("");
        }}>
          <option value="">참여사 선택</option>
          {members.map(item => <option key={item.id} value={item.id}>{item.name} · {item.category} · {item.region}</option>)}
        </select>
      </label>
      <label className="min-w-0">지역 묶음<select key={memberId + existing} className={input} aria-label="지역 묶음" name="group" required defaultValue={current?.region_group_id ?? ""}>
        {!current && <option value="">묶음 선택</option>}
        {available.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
      </select></label>
      {member && <p className="break-words sm:col-span-2">분야 {member.category} · 지역 {member.region}</p>}
      {!members.length && <p role="status">선택할 수 있는 참여사가 없습니다.</p>}
      {member && !available.length && <p role="alert">해당 참여사와 맞는 지역 묶음이 없습니다.</p>}
      {!current && <label className="min-w-0">혜택 이름<input className={input} required name="title" maxLength={80} /></label>}
      <label className="min-w-0">혜택 조건(한 줄)<input className={input} name="condition" maxLength={80} placeholder="예: 첫 주문에 한해 적용" /></label>
      {!current && <>
        <label className="min-w-0">시작일<input className={input} name="start" type="date" required /></label>
        <label className="min-w-0">종료일(당일 포함)<input className={input} name="end" type="date" required /></label>
      </>}
      <Button type="submit" disabled={busy || !available.length}>{current ? "기존 혜택 연결" : "승인 대기로 등록"}</Button>
    </form>
    <p role="status">{notice}</p>
  </section>;
}
