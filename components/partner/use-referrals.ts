"use client";

import { useEffect, useState } from "react";
import type { ReferralRow } from "@/domains/partner/referral-display";

type Action = { action: "accepted" | "rejected" | "assign" } | { action: "schedule"; due_at: string };

export function useReferrals() {
  const [rows, setRows] = useState<ReferralRow[] | null>(null);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/partner-referrals", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) return null;
        const data = await response.json();
        return data.enabled === true && Array.isArray(data.referrals) ? data.referrals : null;
      })
      .then(result => { if (!controller.signal.aborted) setRows(result); })
      .catch(() => { if (!controller.signal.aborted) setRows(null); });
    return () => controller.abort();
  }, [revision]);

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
