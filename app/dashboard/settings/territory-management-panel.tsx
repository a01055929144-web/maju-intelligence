"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, MapPinned, Plus, Save, X } from "lucide-react";
import { RegionPicker } from "@/components/region-picker";
import type { CompanyStaffMemberOption, DeliveryTerritoryItem } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { CardButton } from "@/components/ui/card-button";

type Draft = { id?: string; name: string; isActive: boolean; areasText: string; staffMemberIds: string[] };
const EMPTY_DRAFT: Draft = { name: "", isActive: true, areasText: "", staffMemberIds: [] };

export function TerritoryManagementPanel({
  companyId,
  canManage,
  initialStaff,
  initialTerritories
}: {
  companyId: string;
  canManage: boolean;
  initialStaff: CompanyStaffMemberOption[];
  initialTerritories: DeliveryTerritoryItem[];
}) {
  const [territories, setTerritories] = useState(initialTerritories);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const editing = Boolean(draft.id || draft.name || draft.areasText || draft.staffMemberIds.length);
  const staffById = useMemo(() => new Map(initialStaff.map((staff) => [staff.id, staff])), [initialStaff]);
  const takenAreas = useMemo(() => new Map(territories.filter((item) => item.id !== draft.id && item.isActive).flatMap((item) => item.areas.map((area) => [area, item.name] as const))), [draft.id, territories]);

  function open(item: DeliveryTerritoryItem) {
    setDraft({ id: item.id, name: item.name, isActive: item.isActive, areasText: item.areas.join("\n"), staffMemberIds: item.defaultStaff.map((staff) => staff.staffMemberId) });
    setMessage("");
  }

  function moveStaff(index: number, direction: -1 | 1) {
    const next = [...draft.staffMemberIds];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setDraft({ ...draft, staffMemberIds: next });
  }

  async function save(nextActive = draft.isActive) {
    if (!draft.name.trim() || saving) return;
    setSaving(true);
    setFailed(false);
    setMessage("저장 중입니다...");
    const areas = draft.areasText.split(/[\n,]/).map((value) => value.trim()).filter(Boolean);
    const response = await fetch("/api/customer/territories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...draft, companyId, isActive: nextActive, areas, staffMemberIds: draft.staffMemberIds })
    }).catch(() => null);
    const payload = await response?.json().catch(() => null);
    setSaving(false);
    if (!response?.ok || !Array.isArray(payload?.territories) || !payload.territories.some((item: DeliveryTerritoryItem) => item.id === payload.id)) {
      setFailed(true);
      setMessage(payload?.error || "권역을 저장하지 못했습니다.");
      return;
    }
    setTerritories(payload.territories || []);
    setDraft(EMPTY_DRAFT);
    setMessage(nextActive ? "권역을 저장했습니다." : "권역을 비활성화하고 시·군·구 연결을 해제했습니다.");
  }

  return (
    <section className="maju-section-card">
      <div className="maju-card-header flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-bold text-teal-700"><MapPinned className="h-4 w-4" /> 배송 권역</p>
          <h2 className="text-2xl font-black text-slate-950">권역과 기본 담당자</h2>
          <p className="mt-2 text-sm font-semibold text-slate-500">시·군·구를 권역으로 묶고 신규 거래처의 기본 담당자 순서를 정합니다.</p>
        </div>
        <Button variant="outline" disabled={!canManage} onClick={() => setDraft(EMPTY_DRAFT)} type="button">
          <Plus className="mr-1 inline h-4 w-4" /> 새 권역
        </Button>
      </div>
      <div className="grid gap-4 p-4 xl:grid-cols-[minmax(0,0.6fr)_minmax(0,1.4fr)]">
        <div className="space-y-2">
          {territories.length ? territories.map((item) => (
            <CardButton aria-pressed={draft.id === item.id} key={item.id} onClick={() => open(item)} type="button">
              <div className="flex items-center justify-between gap-2"><strong className="text-slate-950">{item.name}</strong><span className={`text-xs font-bold ${item.isActive ? "text-emerald-700" : "text-slate-400"}`}>{item.isActive ? "활성" : "비활성"}</span></div>
              <p className="mt-1 text-sm text-slate-500">{item.areas.length ? item.areas.join(" · ") : "연결된 시·군·구 없음"}</p>
              <p className="mt-2 text-xs font-semibold text-slate-500">기본 담당자 {item.defaultStaff.length}명</p>
            </CardButton>
          )) : <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">아직 등록된 권역이 없습니다.</div>}
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <label className="text-sm font-bold text-slate-700">권역명</label>
          <input className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5" disabled={!canManage} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="예: 강남권" value={draft.name} />
          <label className="mt-4 block text-sm font-bold text-slate-700">포함 시·군·구</label>
          {/* 11/4: 글자로 입력하지 않고 지도·목록에서 고릅니다. 다른 권역이 쓰는 지역은 고를 수 없습니다. */}
          <div className="mt-2"><RegionPicker disabled={!canManage} onChange={(next) => setDraft({ ...draft, areasText: next.join("\n") })} taken={takenAreas} title="포함 지역" value={draft.areasText.split(/[\n,]/).map((item) => item.trim()).filter(Boolean)} /></div>
          <p className="mt-1 text-xs text-slate-500">한 시·군·구는 한 권역에만 연결됩니다.</p>
          <label className="mt-4 block text-sm font-bold text-slate-700">기본 담당자 우선순위</label>
          <div className="mt-2 space-y-2">
            {draft.staffMemberIds.map((id, index) => (
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2" key={`${id}-${index}`}>
                <span className="w-6 text-center text-xs font-black text-teal-700">{index + 1}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-slate-700">{staffById.get(id)?.name || "미확인 직원"}</span>
                <Button aria-label="위로" disabled={index === 0} onClick={() => moveStaff(index, -1)} size="icon" type="button" variant="ghost"><ChevronUp className="h-4 w-4" /></Button>
                <Button aria-label="아래로" disabled={index === draft.staffMemberIds.length - 1} onClick={() => moveStaff(index, 1)} size="icon" type="button" variant="ghost"><ChevronDown className="h-4 w-4" /></Button>
                <Button aria-label="제거" onClick={() => setDraft({ ...draft, staffMemberIds: draft.staffMemberIds.filter((_, current) => current !== index) })} size="icon" type="button" variant="ghost"><X className="h-4 w-4" /></Button>
              </div>
            ))}
            <select className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm" disabled={!canManage} onChange={(event) => { const id = event.target.value; if (id && !draft.staffMemberIds.includes(id)) setDraft({ ...draft, staffMemberIds: [...draft.staffMemberIds, id] }); event.target.value = ""; }} defaultValue="">
              <option value="">담당자 추가</option>
              {initialStaff.filter((staff) => !draft.staffMemberIds.includes(staff.id)).map((staff) => <option key={staff.id} value={staff.id}>{staff.name}</option>)}
            </select>
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p role={failed ? "alert" : "status"} className={`text-sm font-semibold ${failed ? "text-rose-700" : "text-slate-600"}`}>{message}</p>
            <div className="flex gap-2">
              {draft.id && draft.isActive ? <Button variant="danger" disabled={!canManage || saving} onClick={() => save(false)} type="button">비활성화</Button> : null}
              <Button  disabled={!canManage || saving || !editing || !draft.name.trim()} onClick={() => save(true)} type="button"><Save className="mr-1 inline h-4 w-4" />{saving ? "저장 중" : "권역 저장"}</Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
