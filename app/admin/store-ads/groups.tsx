"use client";

import { useState, useRef, type FormEvent } from "react";
import { IconActionButton } from "@/components/ui/icon-action-button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { CommonDataTable } from "@/components/common-data-table";
import type { AdCommand, Region } from "@/lib/store-ads";

export async function submitAd(command: AdCommand) {
  const response = await fetch("/api/admin/store-ads", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command),
  });
  if (!response.ok) throw new Error(response.status === 409 ? "이미 사용 중입니다. 새 지역 묶음을 만들어 주세요." : "입력과 권한을 확인해 주세요.");
}

export function AdGroups({ groups, companies, areas }: {
  groups: Region[]; companies: { id: string; name: string }[]; areas: Record<string, string[]>;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { confirm, confirmDialog } = useConfirm();
  const router = useRouter();
  const [editing, setEditing] = useState<Region | null>(null);
  const [districts, setDistricts] = useState<string[]>([]);
  const [all, setAll] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  function choose(group: Region | null) {
    setEditing(group);
    setDistricts(group?.districts ?? []);
    setAll(group?.all_dongs ?? false);
    setMessage("");
  }
  async function run(command: AdCommand) {
    if (busy) return;
    setBusy(true);
    try {
      await submitAd(command);
      choose(null);
      router.refresh();
      formRef.current?.reset();
      setMessage("지역 묶음을 반영했습니다.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "잠시 후 다시 시도하세요."); }
    finally { setBusy(false); }
  }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const group = { name: String(data.get("name")), districts, all_dongs: all, dong_pairs: data.getAll("dong").map(String),
      company_ids: data.getAll("company").map(String) };
    if (!districts.length || (!all && !group.dong_pairs.length)) return setMessage("시·군·구와 동을 선택해 주세요.");
    if (!group.company_ids.length && !data.has("everyone")) return setMessage("회사를 선택하거나 허용 회사 전체를 확인해 주세요.");
    if (editing?.company_ids.some(id => !companies.some(c => c.id === id))) return setMessage("대상에서 제외된 회사가 있어 새 묶음이 필요합니다.");
    void run(editing ? { action: "edit", id: editing.id, group } : { action: "create", group });
  }
  return <section className="space-y-3">
    <h2 className="text-base font-semibold">지역 묶음</h2>
    <form ref={formRef} key={editing?.id ?? "new"} className="space-y-3" onSubmit={save}>
      <label className="block">묶음 이름<input className="block min-h-11 w-full rounded-md border border-slate-300 px-3" required name="name" maxLength={80} defaultValue={editing?.name} /></label>
      <fieldset><legend>시·군·구</legend>
        {Object.keys(areas).map(area => <label key={area} className="inline-flex min-h-11 items-center gap-2 pr-4">
          <input type="checkbox" checked={districts.includes(area)} onChange={e => setDistricts(e.target.checked ? [...districts,area] : districts.filter(d => d !== area))} />{area}</label>)}
      </fieldset>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />선택 지역의 모든 동</label>
      {!all && districts.map(area => <fieldset key={area}><legend>{area} 행정동</legend>
        {areas[area]?.map(dong => <label key={dong} className="inline-flex min-h-11 items-center gap-2 pr-4">
          <input type="checkbox" name="dong" value={area + "/" + dong} defaultChecked={editing?.dong_pairs.includes(area + "/" + dong)} />{dong}</label>)}
      </fieldset>)}
      <fieldset><legend>대상 회사</legend>
        {companies.map(c => <label className="inline-flex min-h-11 items-center gap-2 pr-4" key={c.id}>
          <input type="checkbox" name="company" value={c.id} defaultChecked={editing?.company_ids.includes(c.id)} />{c.name}</label>)}
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="everyone" />회사 미선택 시 허용 회사 전체에 적용</label>
      </fieldset>
      <Button disabled={busy || !companies.length} type="submit">{editing ? "변경 저장" : "묶음 등록"}</Button>
      {editing && <Button type="button" variant="outline" onClick={() => choose(null)}>취소</Button>}
    </form>
    {confirmDialog}
    <p role="status">{message}</p>
    <CommonDataTable settingsKey="admin-store-ad-groups" phoneCards rows={groups} rowKey={g => g.id} columns={[
      { key: "name", label: "묶음", value: g => g.name },
      { key: "area", label: "범위", value: g => (g.all_dongs ? g.districts : g.dong_pairs).join(", ") },
      { key: "company", label: "회사", value: g => g.company_ids.length ? g.company_ids.length + "곳" : "허용 전체" },
      { key: "actions", label: "관리", exportable: false, value: () => "", render: g => <>
        <IconActionButton action="edit" label={g.name + " 수정"} disabled={busy} onClick={() => choose(g)} />
        <IconActionButton action="delete" label={g.name + " 삭제"} disabled={busy} onClick={async () => { if (await confirm({ title: "지역 묶음 삭제", body: "사용하지 않는 묶음을 삭제할까요?", tone: "danger", confirmLabel: "삭제" })) await run({ action: "delete", id: g.id }); }} />
      </> },
    ]} />
  </section>;
}
