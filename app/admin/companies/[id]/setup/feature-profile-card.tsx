"use client";

import { useEffect, useState } from "react";
import { Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Notice } from "@/components/ui/notice";
import { StatusBadge } from "@/components/ui/status-badge";
import { FEATURE_GROUP_LABELS, type FeatureSwitchGroup } from "@/lib/feature-profiles";

const GROUPS: FeatureSwitchGroup[] = ["sales", "pricing", "store", "delivery", "admin"];
type Payload = { groups: FeatureSwitchGroup[]; isReference: boolean; moneyNote: string; updatedBy: string | null; updatedAt: string | null;
  referenceCompanyId: string | null; referenceCounts: Record<FeatureSwitchGroup, number> | null; unavailable?: boolean; message?: string };

/** 12/28 대표 "고객사 범위·관리는 관리자 페이지에서": 회사별 기능 묶음. 기준 회사가 켠 기능을 묶음 단위로 물려받는다. */
export function FeatureProfileCard({ companyId }: { companyId: string }) {
  const [data, setData] = useState<Payload | null>(null);
  const [groups, setGroups] = useState<FeatureSwitchGroup[]>([]);
  const [isReference, setIsReference] = useState(false);
  const [money, setMoney] = useState(false);
  const [moneyNote, setMoneyNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    void fetch(`/api/admin/companies/feature-profile?companyId=${companyId}`, { cache: "no-store" }).then((response) => response.json())
      .then((payload: Payload) => {
        setData(payload);
        setGroups((payload.groups || []).filter((group) => group !== "money"));
        setMoney((payload.groups || []).includes("money"));
        setIsReference(payload.isReference === true);
        setMoneyNote(payload.moneyNote || "");
      }).catch(() => setData({ unavailable: true, message: "기능 범위를 불러오지 못했습니다." } as Payload));
  }, [companyId]);

  const toggle = (group: FeatureSwitchGroup) => setGroups((current) => current.includes(group) ? current.filter((item) => item !== group) : [...current, group]);
  const save = async () => {
    setBusy(true); setNotice(null);
    try {
      const response = await fetch("/api/admin/companies/feature-profile", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId, groups: isReference ? [] : [...groups, ...(money ? ["money"] : [])], isReference, moneyNote }) });
      const payload = await response.json().catch(() => ({})) as { message?: string; expandedSwitches?: number };
      setNotice(response.ok ? { kind: "success", text: `저장했습니다. 이 서버에 바로, 다른 서버에는 1분 안에 반영됩니다.` } : { kind: "error", text: payload.message || "저장하지 못했습니다." });
    } catch { setNotice({ kind: "error", text: "저장하지 못했습니다. 연결을 확인해 주세요." }); }
    finally { setBusy(false); }
  };

  const counts = data?.referenceCounts;
  return <Card id="feature-profile">
    <CardContent className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-black text-slate-950"><Layers aria-hidden="true" className="h-4 w-4 text-teal-700" />기능 범위</p>
        {isReference ? <StatusBadge tone="active">기준 회사</StatusBadge> : groups.length || money ? <StatusBadge tone="active">{groups.length + (money ? 1 : 0)}개 묶음</StatusBadge> : <StatusBadge tone="neutral">꺼짐</StatusBadge>}
      </div>
      {data?.unavailable ? <Notice kind="error">{data.message}</Notice> : null}
      <p className="text-sm text-slate-600">기준 회사가 켜 둔 기능을 묶음 단위로 물려받습니다. 실험 중이거나 회사 전용 기능은 넘어가지 않습니다.</p>
      {/* 기준 회사는 전체에 한 곳. 다른 회사가 기준이면 이 카드에서는 바꾸지 않는다(실수로 기준이 풀리는 것 방지). */}
      {!data?.referenceCompanyId || data.referenceCompanyId === companyId ? <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
        <input checked={isReference} onChange={(event) => setIsReference(event.target.checked)} type="checkbox" />이 회사를 기준 회사로 지정 (전체에 한 곳, 최초 1번)
      </label> : <p className="text-xs text-slate-600">기준 회사는 이미 정해져 있습니다. 아래에서 이 회사가 쓸 묶음만 고르면 됩니다.</p>}
      {isReference && data?.referenceCompanyId === companyId ? <p className="text-xs font-semibold text-amber-800">체크를 풀면 기준 회사가 없어져 다른 고객사의 묶음 기능이 모두 꺼집니다.</p> : null}
      {!isReference ? <>
        <div className="flex flex-wrap gap-2">
          {GROUPS.map((group) => <Chip aria-pressed={groups.includes(group)} key={group} onClick={() => toggle(group)} selected={groups.includes(group)}>
            {FEATURE_GROUP_LABELS[group]}{counts ? ` · ${counts[group]}` : ""}</Chip>)}
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
            <input checked={money} onChange={(event) => setMoney(event.target.checked)} type="checkbox" />{FEATURE_GROUP_LABELS.money}{counts ? ` · ${counts.money}` : ""}
          </label>
          {money ? <input aria-label="대표 승인 메모" className="mt-2 h-10 w-full rounded-lg border px-3 text-sm" maxLength={200} onChange={(event) => setMoneyNote(event.target.value)}
            placeholder="대표 승인 메모 (예: 12/30 대표 승인 — 입금 배분 시범)" value={moneyNote} /> : null}
        </div>
      </> : null}
      {!data?.referenceCompanyId && !isReference ? <p className="text-xs text-slate-600">아직 기준 회사가 없습니다. 기준 회사를 먼저 지정해야 묶음이 동작합니다.</p> : null}
      {data?.updatedAt ? <p className="text-xs text-slate-600">마지막 변경 {new Date(data.updatedAt).toLocaleString("ko-KR")} · {data.updatedBy || "관리자"}</p> : null}
      {notice ? <Notice kind={notice.kind}>{notice.text}</Notice> : null}
      <Button disabled={busy || data?.unavailable === true || (money && !isReference && !moneyNote.trim())} onClick={() => void save()} type="button">기능 범위 저장</Button>
    </CardContent>
  </Card>;
}
