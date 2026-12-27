"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Loader2, Send } from "lucide-react";
import { buildLeadDmScript, type LeadDmSettings } from "@/components/map/lead-helpers";
import { withPermitLeadCompanyQuery } from "@/components/map/map-place-helpers";
import type { PermitLeadActionResult } from "@/components/sales-route-map-workspace";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { buildInstagramDmUrl, extractInstagramHandle } from "@/domains/lead/contact-channels";
import { DM_QUEUE_DAILY_LIMIT, splitDmQueue } from "@/domains/lead/dm-queue";
import { SALES_OUTREACH_RULES } from "@/domains/lead/outreach-governance";
import { copyText } from "@/lib/copy-text";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import type { PermitLeadItem } from "@/lib/store";

const SKIP_LABEL = { closed: "제외·거절", do_not_contact: "연락 거부", no_instagram: "인스타 없음" } as const;

/**
 * 12/26 대표(CX-DM1) DM 준비함: 고른 리드 중 인스타 아이디가 있는 곳의 문구를 회사 DM 문구로 미리 만든다.
 * 자동 발송은 하지 않는다 — [복사하고 인스타 열기]로 사람이 붙여 넣어 보내고, [보냄]을 누르면 영업 기록(DM 발송)이 남는다.
 * 연락 거부·제외 리드는 빠지고, 영업 수칙을 확인해야 복사할 수 있다.
 */
export function LeadDmQueue({ leads, onAction, onClose }: {
  leads: PermitLeadItem[];
  onAction: (lead: PermitLeadItem, actionType: "dm", result: string, memo: string) => Promise<PermitLeadActionResult>;
  onClose: () => void;
}) {
  const { ready, skipped } = useMemo(() => splitDmQueue(leads), [leads]);
  const [settings, setSettings] = useState<LeadDmSettings | null>(null);
  const [policy, setPolicy] = useState<"loading" | "required" | "saving" | "acknowledged">("loading");
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState<Set<string>>(new Set());
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    void fetchWithTimeout(withPermitLeadCompanyQuery("/api/leads/dm-template"), { cache: "no-store" }, 12000)
      .then(async (response) => { const payload = await response.json().catch(() => null); if (active) setSettings(response.ok && payload ? payload : {}); })
      .catch(() => { if (active) setSettings({}); });
    void fetchWithTimeout(withPermitLeadCompanyQuery("/api/leads/outreach-policy"), { cache: "no-store" }, 12000)
      .then(async (response) => { const payload = await response.json().catch(() => null) as { acknowledged?: boolean } | null; if (active) setPolicy(response.ok && payload?.acknowledged ? "acknowledged" : "required"); })
      .catch(() => { if (active) setPolicy("required"); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!settings) return;
    setMessages((current) => Object.fromEntries(ready.map((lead) => [lead.id, current[lead.id] ?? buildLeadDmScript(lead, settings)])));
  }, [ready, settings]);

  const limitReached = sent.size >= DM_QUEUE_DAILY_LIMIT;

  async function acknowledge() {
    setPolicy("saving");
    const response = await fetchWithTimeout(withPermitLeadCompanyQuery("/api/leads/outreach-policy"), { body: JSON.stringify({}), headers: { "Content-Type": "application/json", "x-maju-surface": "pc" }, method: "POST" }, 12000).catch(() => null);
    const payload = response ? await response.json().catch(() => null) as { acknowledged?: boolean } | null : null;
    setPolicy(response?.ok && payload?.acknowledged ? "acknowledged" : "required");
    if (!response?.ok) setNotice({ text: "영업 수칙 확인을 저장하지 못했습니다.", tone: "error" });
  }

  async function copyAndOpen(lead: PermitLeadItem) {
    const handle = extractInstagramHandle(lead.instagramUrl || "");
    if (!handle || policy !== "acknowledged") return;
    const ok = await copyText(messages[lead.id] || "");
    setNotice(ok ? { text: `${lead.businessName} 문구를 복사했습니다. 열린 인스타 창에 붙여 넣어 보내 주세요.`, tone: "ok" } : { text: "복사 권한이 없어 문구를 직접 선택해 복사해 주세요.", tone: "error" });
    if (ok) setCopied((current) => new Set(current).add(lead.id));
    window.open(buildInstagramDmUrl(handle), "_blank", "noopener,noreferrer");
  }

  async function markSent(lead: PermitLeadItem) {
    if (limitReached) return;
    setBusy(lead.id);
    const outcome = await onAction(lead, "dm", "DM 발송", (messages[lead.id] || "").slice(0, 500));
    setBusy("");
    if (outcome.ok) setSent((current) => new Set(current).add(lead.id));
    setNotice(outcome.ok ? { text: `${lead.businessName} DM 보낸 기록을 남겼습니다.`, tone: "ok" } : { text: outcome.message || "기록하지 못했습니다.", tone: "error" });
  }

  return (
    <Dialog fullScreenOnMobile onClose={onClose} size="lg" title={`DM 준비함 · ${ready.length}곳`}>
      <div className="space-y-3">
        <p className="text-sm text-slate-600">자동으로 보내지 않습니다. [복사하고 인스타 열기] → 인스타에 붙여 넣어 보내기 → [보냄]을 누르면 영업 기록이 남습니다. 오늘 {sent.size}/{DM_QUEUE_DAILY_LIMIT}곳</p>
        {policy === "required" || policy === "saving" ? (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
            <p className="font-bold">보내기 전에 영업 수칙을 확인해 주세요.</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">{SALES_OUTREACH_RULES.map((rule) => <li key={rule}>{rule}</li>)}</ul>
            <Button className="mt-2" disabled={policy === "saving"} onClick={() => void acknowledge()} type="button">{policy === "saving" ? "저장 중" : "확인했습니다"}</Button>
          </div>
        ) : null}
        {notice ? <Notice kind={notice.tone === "ok" ? "success" : "error"}>{notice.text}</Notice> : null}
        {limitReached ? <Notice kind="error">오늘 준비함에서 보낼 수 있는 {DM_QUEUE_DAILY_LIMIT}곳을 모두 보냈습니다. 계정 보호를 위해 내일 이어서 보내 주세요.</Notice> : null}
        {!settings ? <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />문구를 만드는 중입니다.</p> : null}
        <ul className="space-y-3">
          {ready.map((lead) => {
            const handle = extractInstagramHandle(lead.instagramUrl || "");
            const done = sent.has(lead.id);
            return (
              <li className={`rounded-md border p-3 ${done ? "border-teal-200 bg-teal-50/40" : "border-slate-200"}`} key={lead.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="min-w-0 text-sm font-bold text-slate-950">{lead.businessName} <span className="font-semibold text-slate-500">@{handle}</span></p>
                  {done ? <span className="inline-flex items-center gap-1 text-xs font-bold text-teal-700"><Check className="h-4 w-4" />보냄</span> : null}
                </div>
                <textarea aria-label={`${lead.businessName} DM 문구`} className="maju-input mt-2 min-h-24 w-full text-sm" disabled={done} onChange={(event) => setMessages((current) => ({ ...current, [lead.id]: event.target.value }))} value={messages[lead.id] || ""} />
                <div className="mt-2 flex flex-wrap justify-end gap-2">
                  <Button disabled={done || policy !== "acknowledged" || !settings} onClick={() => void copyAndOpen(lead)} type="button" variant="outline"><Copy className="h-4 w-4" />복사하고 인스타 열기</Button>
                  <Button disabled={done || busy === lead.id || limitReached || !copied.has(lead.id)} onClick={() => void markSent(lead)} title={copied.has(lead.id) ? undefined : "먼저 복사하고 인스타에서 보내 주세요."} type="button">{busy === lead.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}보냄</Button>
                </div>
              </li>
            );
          })}
        </ul>
        {!ready.length ? <p className="rounded-md border border-dashed p-4 text-center text-sm text-slate-500">인스타 아이디가 있는 리드가 없습니다. 먼저 [정보 불러오기]로 인스타를 찾아 주세요.</p> : null}
        {skipped.length ? <p className="text-xs text-slate-500">빠진 곳 {skipped.length}곳: {Object.entries(skipped.reduce<Record<string, number>>((acc, item) => { acc[SKIP_LABEL[item.reason]] = (acc[SKIP_LABEL[item.reason]] || 0) + 1; return acc; }, {})).map(([label, count]) => `${label} ${count}`).join(" · ")}</p> : null}
      </div>
    </Dialog>
  );
}
