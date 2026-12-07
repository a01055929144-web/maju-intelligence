"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";

/** ST-1: 매장 로그인만 해제하고 매장 첫 화면(카카오로 로그인)으로 돌아간다. */
export function StoreLogoutButton({ sidebar = false, compact = false }: { readonly sidebar?: boolean; readonly compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  async function logout() {
    setBusy(true);
    await fetch("/api/store/logout", { method: "POST" }).catch(() => undefined);
    window.location.href = "/store";
  }
  if (sidebar) return <Button aria-label="로그아웃" className={`min-h-9 shrink-0 border border-white/15 text-white/70 hover:bg-white/10 hover:text-white ${compact ? "w-9 px-0" : ""}`}
    disabled={busy} onClick={logout} size="sm" title="로그아웃" type="button" variant="ghost"><LogOut aria-hidden className="h-4 w-4" />{compact ? <span className="sr-only">로그아웃</span> : "로그아웃"}</Button>;
  return <Button className="w-full sm:w-auto" disabled={busy} onClick={logout} size="touch" type="button" variant="outline"><LogOut aria-hidden className="h-4 w-4" />로그아웃</Button>;
}
