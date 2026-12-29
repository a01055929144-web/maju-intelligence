"use client";

import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { BottomSheet, MobileButton } from "@/components/ui/mobile";

export function NewLeadSheet({ companyId }: { companyId: string }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "").trim();
    const row = { businessName: value("businessName"), industry: value("industry"), address: value("address"), phone: value("phone") };
    const missing = (["businessName", "industry", "address"] as const).find(key => !row[key]);
    if (missing) {
      event.currentTarget.querySelector<HTMLInputElement>(`input[name="${missing}"]`)?.focus();
      setError("매장명, 업종, 매장 주소를 입력해 주세요.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/leads/permits", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId, rows: [row] }),
      });
      if (response.status === 403) return setError("리드 등록 권한을 관리자에게 확인해 주세요.");
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (result.inserted === 1) setSaved("리드를 등록했습니다.");
      else if (result.updated === 1) setSaved("기존 리드 정보를 갱신했습니다.");
      else setError("등록 결과를 확인하지 못했습니다. 목록에서 먼저 확인해 주세요.");
    } catch {
      setError("저장 결과를 확인하지 못했습니다. 목록을 확인한 뒤 다시 시도해 주세요.");
    } finally {
      setSaving(false);
    }
  }

  return <>
    <MobileButton className="fixed right-3 top-0.5 z-30 gap-1" size="sm" onClick={() => { setOpen(true); setError(""); setSaved(""); }}>
      <Plus aria-hidden="true" className="h-4 w-4" />신규 리드
    </MobileButton>
    {open && <BottomSheet title="신규 리드 등록" onClose={saving ? undefined : () => setOpen(false)}>
      {saved ? <div className="space-y-4">
        <p role="status">{saved}</p>
        <MobileButton className="w-full" onClick={() => window.location.reload()}>리드 목록 새로고침</MobileButton>
      </div> : <form className="space-y-4 text-sm" onSubmit={submit}>
        <fieldset disabled={saving} className="min-w-0 space-y-3">
          <legend className="font-bold">매장 기본 정보</legend>
          {([["businessName", "매장명"], ["industry", "업종"], ["address", "매장 주소"], ["phone", "담당자 연락처"]] as const).map(([name, label]) =>
            <label key={name} className="block font-semibold">{label} {name === "phone" ? "(선택)" : "(필수)"}
              <input className="mobile-input mt-1 block min-h-11 w-full rounded-md border px-3 text-base" name={name}
                type={name === "phone" ? "tel" : "text"} required={name !== "phone"} autoComplete="off" />
            </label>)}
        </fieldset>
        {error && <p role="alert" className="text-rose-700">{error}</p>}
        <MobileButton type="submit" size="lg" disabled={saving} className="w-full">{saving ? "저장 중…" : "리드 등록"}</MobileButton>
      </form>}
    </BottomSheet>}
  </>;
}
