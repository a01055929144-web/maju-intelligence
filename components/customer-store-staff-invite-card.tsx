"use client";

import { useCallback, useEffect, useState } from "react";
import { CopyTextButton } from "./copy-text-button";
import { shareToKakao } from "@/lib/kakao-share";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";

type Invite = { id: string; displayName: string; phoneLast4: string; expiresAt: string; status: "pending" | "joined" | "cancelled" | "expired" };
type State = { storeReady: boolean; invites: Invite[] };
const statusText = { pending: "초대 대기", joined: "가입 완료", cancelled: "회수됨", expired: "기간 지남" };

export function CustomerStoreStaffInviteCard({ customerId }: { customerId: string }) {
  const { confirm, confirmDialog } = useConfirm();
  const [state, setState] = useState<State | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [inviteUrl, setInviteUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const url = `/api/customers/${encodeURIComponent(customerId)}/store-staff-invites`;

  const load = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch(url, { cache: "no-store", signal });
    if (response.status === 404) return;
    const body = await response.json() as State & { message?: string };
    if (!response.ok) throw new Error(body.message || "직원 등록 내역을 불러오지 못했습니다.");
    if (!signal?.aborted) setState(body);
  }, [url]);
  useEffect(() => {
    const controller = new AbortController();
    setState(null); setInviteUrl(""); setError("");
    void load(controller.signal).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "직원 등록 내역을 불러오지 못했습니다.");
    });
    return () => controller.abort();
  }, [load]);

  async function create() {
    if (busy) return;
    setBusy(true); setError(""); setInviteUrl("");
    try {
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: name, phone }) });
      const body = await response.json() as { inviteUrl?: string; message?: string };
      if (!response.ok || !body.inviteUrl) throw new Error(body.message || "직원 초대를 만들지 못했습니다.");
      setInviteUrl(body.inviteUrl); setName(""); setPhone(""); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "직원 초대를 만들지 못했습니다."); }
    finally { setBusy(false); }
  }

  async function cancel(inviteId: string) {
    if (busy || !(await confirm({ body: "이 직원 초대를 회수할까요? 전달한 링크도 사용할 수 없게 됩니다.", confirmLabel: "초대 회수" }))) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(url, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ inviteId }) });
      if (!response.ok) throw new Error("초대를 회수하지 못했습니다.");
      setInviteUrl(""); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "초대를 회수하지 못했습니다."); }
    finally { setBusy(false); }
  }

  if (!state && !error) return null;
  return <section aria-label="매장 직원 사전 등록" className="mt-3 space-y-3 rounded-lg border bg-white p-3">{confirmDialog}
    <h4 className="text-sm font-semibold">매장 직원 사전 등록</h4>
    <p className="text-sm text-slate-600">직원 이름과 휴대폰을 먼저 등록하고 전용 링크를 카카오톡으로 전달하세요. 직원의 카카오 번호가 등록 번호와 같아야 연결됩니다.</p>
    {state && !state.storeReady && <p className="text-sm text-amber-800">점주가 매장을 먼저 개통해야 직원이 초대를 수락하고 사용할 수 있습니다.</p>}
    <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
      <input aria-label="직원 이름" className="min-h-11 min-w-0 rounded-lg border px-3" maxLength={100} onChange={event => setName(event.target.value)} placeholder="직원 이름" value={name} />
      <input aria-label="직원 휴대폰" className="min-h-11 min-w-0 rounded-lg border px-3" inputMode="tel" onChange={event => setPhone(event.target.value)} placeholder="010-0000-0000" value={phone} />
      <button className="maju-button-primary min-h-11 px-4 disabled:opacity-50" disabled={busy || !name.trim() || !/^010[-\s]?\d{4}[-\s]?\d{4}$/.test(phone.trim())} onClick={() => void create()} type="button">직원 등록·초대</button>
    </div>
    {inviteUrl && <div className="space-y-2 rounded-lg bg-teal-50 p-3 text-sm" role="status">
      <p>초대 링크가 준비됐습니다. 이 화면을 닫으면 링크는 다시 볼 수 없으며 새로 등록해야 합니다.</p>
      <div className="flex flex-wrap gap-2"><CopyTextButton label="링크 복사" text={inviteUrl} />
        <button className="maju-button-secondary min-h-11" onClick={() => void shareToKakao({ title: "MAJU 매장 직원 초대", description: "카카오로 가입하면 등록된 매장으로 연결됩니다.", buttonTitle: "초대 수락하기", url: inviteUrl })} type="button">카카오톡으로 보내기</button></div>
    </div>}
    {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}
    {state?.invites.length ? <ul className="space-y-2">{state.invites.map(invite => <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 text-sm" key={invite.id}>
      <span>{invite.displayName} · 휴대폰 끝 {invite.phoneLast4} · {statusText[invite.status]}</span>
      {invite.status === "pending" && <Button variant="outline" disabled={busy} onClick={() => void cancel(invite.id)} type="button">초대 회수</Button>}
    </li>)}</ul> : state ? <p className="text-sm text-slate-600">등록된 직원이 없습니다.</p> : null}
  </section>;
}
