"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";

export function SignupPrice({ companyId, initial }: { companyId: string; initial: boolean }) {
  const [enabled, setEnabled] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [stale, setStale] = useState(false);
  const { confirm, confirmDialog } = useConfirm();

  async function change() {
    const label = enabled ? "끄기" : "켜기";
    if (!await confirm({
      title: "가입 즉시 가격 공개 " + label, confirmLabel: label, tone: "default",
      body: enabled ? "기존 가격 공개 확인 절차를 다시 사용합니다." : "매장이 가입하면 별도 확인 없이 가격을 볼 수 있습니다. 계속할까요?",
    })) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/companies/${encodeURIComponent(companyId)}/signup-price`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !enabled, expected: enabled }),
      });
      const data = await response.json();
      if (!response.ok || data.enabled !== !enabled) throw new Error(data.message || "설정을 다시 조회해 주세요.");
      setEnabled(data.enabled);
      setMessage("저장했습니다.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "저장 여부를 다시 확인하세요.");
      setStale(true);
    } finally {
      setBusy(false);
    }
  }

  return <section className="space-y-3">
    <h2 className="font-semibold">카카오 가입 즉시 가격 공개</h2>
    <p>{stale ? "새로고침 후 현재 상태를 확인하세요." : enabled ? "가입 즉시 공개 중 — 확인 없이 가격이 보입니다" : "꺼짐 · 기존 가격 공개 확인 절차를 따릅니다."}</p>
    <Button variant="outline" size="touch" disabled={busy || stale} onClick={() => void change()}>{enabled ? "끄기" : "켜기"}</Button>
    {stale && <Button variant="outline" size="touch" onClick={() => window.location.reload()}>상태 다시 조회</Button>}
    <p role="status">{message}</p>
    {confirmDialog}
  </section>;
}
