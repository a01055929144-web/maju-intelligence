"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MobileButton } from "@/components/ui/mobile";
import type { CrmItem } from "@/domains/crm";
import { CrmNoteForm, CrmTimeline } from "./index";

type Candidate = { kind: "lead" | "customer" | "store"; id: string; name: string; reason: "owner" | "phone" | "business" | "district_name" };
type Subject = {
  notes: { id: string; body: string; createdAt: string }[];
  candidates: Candidate[];
  link: { id: string; leadId: string | null; customerId: string | null; storeAccountId: string | null } | null;
};
const reasons = { owner: "점주 일치", phone: "전화 일치", business: "사업자 일치", district_name: "지역·상호 유사" };
const targets = { lead: "leadId", customer: "customerId", store: "storeAccountId" };

export function CrmSubjectPanel({ item, createLead }: { item: CrmItem; createLead?: (industry: string, address: string) => Promise<string> }) {
  const url = "/api/crm/subjects/" + item.kind + "/" + encodeURIComponent(item.id);
  const [data, setData] = useState<Subject | null>(null);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [selected, setSelected] = useState<Candidate | null>(null);
  const [confirmCreate, setConfirmCreate] = useState(false);
  const [industry, setIndustry] = useState("");
  const [address, setAddress] = useState("");
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { cache: "no-store", signal: controller.signal }).then(async response => {
      const value = await response.json();
      if (controller.signal.aborted) return;
      if (response.status === 404 && value.enabled === false) { setMessage(""); return; }
      if (!response.ok || !value.enabled || !Array.isArray(value.candidates) || !Array.isArray(value.notes)) throw new Error();
      setData(value);
    }).catch(() => { if (!controller.signal.aborted) setMessage("연결 정보와 메모를 조회하지 못했습니다."); });
    return () => controller.abort();
  }, [url, revision]);

  async function save(method: "POST" | "PUT" | "DELETE", body: object) {
    if (pending) return false;
    setPending(true);
    try {
      const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (response.status === 404) { setData(null); setMessage(""); return false; }
      if (!response.ok && response.status !== 409) throw new Error();
      setSelected(null);
      setData(null);
      setMessage(response.ok ? "반영했습니다." : "연결이 변경돼 다시 조회했습니다. 확인 후 선택해 주세요.");
      setRevision(n => n + 1);
      return response.ok;
    } catch { setMessage("저장 결과를 확인하지 못했습니다. 다시 조회해 주세요."); return false; }
    finally { setPending(false); }
  }

  async function register() {
    if (!createLead || pending || submitted || !item.counterparty.trim() || !industry.trim() || !address.trim()) return;
    setPending(true);
    try {
      const response = await fetch(url, { cache: "no-store" });
      const latest = await response.json();
      if (response.status === 404 && latest.enabled === false) { setData(null); setMessage(""); return; }
      if (!response.ok || latest.enabled !== true || !Array.isArray(latest.candidates)) throw new Error();
      if (latest.link || latest.candidates.length) {
        setData(latest);
        setSelected(null);
        setMessage("연결 정보가 변경됐습니다. 등록 전에 후보를 확인해 주세요.");
        return;
      }
      setSubmitted(true);
      setMessage(await createLead(industry.trim(), address.trim()));
      setRevision(n => n + 1);
    } catch { setMessage("등록 결과를 확인하지 못했습니다. 리드 목록을 먼저 확인해 주세요."); }
    finally { setPending(false); }
  }

  if (!data && !message) return null;
  return <div className="space-y-2 break-words">
    {message && <p role="status">{message}</p>}
    {!data ? <MobileButton type="button" variant="secondary" onClick={() => setRevision(n => n + 1)}>다시 조회</MobileButton> : <>
      {data.link ? <div className="flex flex-wrap items-center gap-2">
        <span>연결됨</span>
        {data.link.leadId && <Link className="underline" href={`/leads/${encodeURIComponent(data.link.leadId)}?type=permit`}>연결 리드 보기</Link>}
        <MobileButton type="button" variant="secondary" disabled={pending} onClick={() => void save("DELETE", { linkId: data.link?.id })}>연결 해제</MobileButton>
      </div> : data.candidates.length ? <>
        <h4 className="font-semibold">이 매장인가요?</h4>
        {data.candidates.map(candidate => <label key={candidate.kind + candidate.id} className="flex min-h-11 items-center gap-2">
          <input type="radio" name={item.id} disabled={pending} checked={selected === candidate} onChange={() => setSelected(candidate)} />
          {candidate.name} · {reasons[candidate.reason]}
        </label>)}
        <MobileButton type="button" disabled={!selected || pending} onClick={() => selected && void save("PUT", {
          [targets[selected.kind]]: selected.id, method: "suggested_confirmed", consent: true,
        })}>선택한 대상에 연결</MobileButton>
      </> : createLead && !submitted && <>
        <p>일치하는 후보가 없습니다. 등록 후에도 직접 연결해야 합니다.</p>
        {!confirmCreate ? <MobileButton type="button" disabled={pending} onClick={() => setConfirmCreate(true)}>리드로 만들기</MobileButton>
          : <form className="space-y-2" onSubmit={event => { event.preventDefault(); void register(); }}>
            <p className="break-all">매장명 · {item.counterparty}</p>
            <label className="block">업종<input className="maju-input block w-full" required disabled={pending} value={industry} onChange={event => setIndustry(event.target.value)} /></label>
            <label className="block">매장 주소<input className="maju-input block w-full" required disabled={pending} value={address} onChange={event => setAddress(event.target.value)} /></label>
            <MobileButton type="submit" disabled={pending || !item.counterparty.trim() || !industry.trim() || !address.trim()}>등록 확인</MobileButton>
            <MobileButton type="button" variant="secondary" disabled={pending} onClick={() => setConfirmCreate(false)}>취소</MobileButton>
          </form>}
      </>}
      <CrmNoteForm busy={pending} onSave={body => save("POST", { body })} />
      <CrmTimeline events={data.notes.map(note => ({ id: note.id, at: note.createdAt, actor: "담당자 미제공", kind: "메모", memo: note.body }))} />
    </>}
  </div>;
}
