"use client";

import { useEffect, useState } from "react";
import { StoreButton, storeCardClass } from "./ui/store/store-button";
import { Notice } from "./ui/notice";

const labels = { received: "주문 접수", cutoff: "주문 마감", departed: "배송 출발" };
type Preferences = Record<keyof typeof labels, boolean>;

export function StoreOwnerAlertSettings({ query }: { query: string }) {
  const url = "/api/store/alert-settings?" + query;
  const [draft, setDraft] = useState<Preferences | null>(null);
  const [status, setStatus] = useState("loading");
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (controller.signal.aborted || response.status === 404 || response.status === 403) return;
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted) { setDraft(data); setStatus("idle"); }
      }).catch(() => { if (!controller.signal.aborted) setStatus("error"); });
    return () => controller.abort();
  }, [url]);

  async function save() {
    setStatus("saving");
    try {
      const response = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
      if (response.status === 404 || response.status === 403) { setDraft(null); setStatus("hidden"); return; }
      if (!response.ok) throw new Error();
      setDraft(await response.json());
      setStatus("saved");
    } catch { setStatus("error"); }
  }

  if (!draft) return status === "error" ? <Notice kind="error">알림 설정을 불러오지 못했습니다.</Notice> : null;
  return <section id="store-alerts" aria-label="점주 알림 설정" className={`scroll-mt-20 ${storeCardClass}`}>
    <h3 className="font-bold">점주 알림 설정</h3>
    {(Object.keys(labels) as (keyof Preferences)[]).map(key =>
      <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 text-sm" key={key}>
        {labels[key]}
        <input type="checkbox" className="h-5 w-5 accent-teal-700" checked={draft[key]} disabled={status === "saving"}
          onChange={event => { setDraft({ ...draft, [key]: event.target.checked }); setStatus("dirty"); }} />
      </label>)}
    <StoreButton className="w-full sm:w-auto" disabled={status !== "dirty" && status !== "error"} onClick={save}>
      {status === "saving" ? "저장 중" : "알림 설정 저장"}
    </StoreButton>
    {status === "saved" && <p role="status" className="text-sm">알림 설정을 저장했습니다.</p>}
    {status === "error" && <Notice kind="error">저장하지 못했습니다. 다시 시도해 주세요.</Notice>}
  </section>;
}
