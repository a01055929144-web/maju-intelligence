"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { usePrompt } from "@/components/ui/confirm-dialog";

/** 컨택 기록 취소(삭제 아님). 취소하면 목록에서 빠지고 리드의 최근 연락이 다시 계산됩니다. */
export function VoidContactButton({ actionId, companyId }: { actionId: string; companyId?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { prompt, promptDialog } = usePrompt();
  async function run() {
    const reason = await prompt({ title: "컨택 기록 취소", body: "취소하면 목록에서 빠지고 리드의 최근 연락이 다시 계산됩니다.", label: "취소 사유", defaultValue: "잘못 기록", confirmLabel: "기록 취소", cancelLabel: "닫기" });
    if (reason === null) return;
    setBusy(true);
    setError("");
    const response = await fetch("/api/leads/actions/void", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actionId, companyId, reason })
    }).catch(() => null);
    const payload = response ? ((await response.json().catch(() => null)) as { message?: string } | null) : null;
    setBusy(false);
    if (!response?.ok) {
      setError(payload?.message || "기록을 취소하지 못했습니다.");
      return;
    }
    router.refresh();
  }
  return (
    <span className="inline-grid gap-1">
      {promptDialog}
      <Button className="border-rose-200 text-rose-700 hover:bg-rose-50" disabled={busy} onClick={() => void run()} size="sm" type="button" variant="outline">
        {busy ? "취소 중" : "기록 취소"}
      </Button>
      {error ? <span className="text-xs font-semibold text-rose-700" role="alert">{error}</span> : null}
    </span>
  );
}
