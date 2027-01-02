"use client";

import { useEffect, useState } from "react";
import type { ReferralRow } from "@/domains/partner/referral-display";

type Action = { action: "accepted" | "rejected" | "assign" | "contacted" | "quoted" | "first_trade" | "refuse" }
  | { action: "schedule"; due_at: string } | { action: "closed"; end_reason: "store_closed" | "contract_ended" | "manual" };

function useList(url: string, revision: number, recipient?: string) {
  const [rows, setRows] = useState<ReferralRow[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) return null;
        const data = await response.json();
        if (data.enabled !== true || !Array.isArray(data.referrals)) return null;
        // 화면에서 쓰지 않는 지역 등은 상태에 보관하지 않는다.
        return data.referrals.map((row: ReferralRow) => ({
          contact_phone: recipient && row.target_company_id === recipient && row.source_company_id !== recipient
            && !row.refused_at && !row.relationship_ended_at && row.status !== "sent" && row.status !== "rejected" ? row.contact_phone : null,
          id: row.id, store_name: row.store_name, category: row.category, status: row.status,
          source_company_id: row.source_company_id, target_company_id: row.target_company_id,
          consent_at: row.consent_at, due_at: row.due_at, updated_at: row.updated_at,
          assignee: row.assignee, relationship_ended_at: row.relationship_ended_at, refused_at: row.refused_at,
        }));
      })
      .then(result => { if (!controller.signal.aborted) setRows(result); })
      .catch(() => { if (!controller.signal.aborted) setRows(null); });
    return () => controller.abort();
  }, [revision, url, recipient]);
  return { rows, setRows };
}

export function useOperationsList(companyId: string) {
  return useList(`/api/partner-referrals?companyId=${encodeURIComponent(companyId)}`, 0).rows;
}

export function useReferrals(companyId: string) {
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const { rows, setRows } = useList("/api/partner-referrals", revision, companyId);

  async function save(row: ReferralRow, decision: Action) {
    if (pending) return;
    setPending(true);
    try {
      const response = await fetch("/api/partner-referrals", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, updated_at: row.updated_at, ...decision }),
      });
      if (response.status === 409) setNotice("다른 변경이 있어 최신 상태를 불러왔습니다. 다시 확인해 주세요.");
      else if (response.ok && (await response.json()).ok === true) setNotice("반영했습니다.");
      else throw new Error();
      setRows(null);
      setRevision(value => value + 1);
    } catch {
      setNotice("저장 결과를 확인하지 못했습니다. 새로고침 후 확인해 주세요.");
    } finally {
      setPending(false);
    }
  }
  return { rows, pending, notice, save };
}
