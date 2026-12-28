"use client";
import { useEffect, useState } from "react";
import { useOrderAutoRefresh } from "@/hooks/use-order-auto-refresh";
import { NotificationList } from "./ui/notification-list";
import { ErrorState, LoadingState } from "./ui/state";
import { Notice } from "./ui/notice";
import { Button } from "./ui/button";
import { STORE_NOTIFICATION_TITLES, type CompanyNotification } from "@/lib/notification-list";
import Link from "next/link";

export function StoreNotificationSettings({ compactEmpty = false }: { compactEmpty?: boolean }) {
  const [items, setItems] = useState<CompanyNotification[] | null>(null), [busy, setBusy] = useState<string | null>(null), [error, setError] = useState(""), [hidden, setHidden] = useState(false);
  const [newOrderCount, setNewOrderCount] = useState<number | null>(null), [liveUpdates, setLiveUpdates] = useState(false);
  const [newOrders, setNewOrders] = useState<CompanyNotification[] | null>(null);
  const load = async () => {
    try {
      const [response, countResponse] = await Promise.all([fetch("/api/customer/store-notifications", { cache: "no-store" }), fetch("/api/customer/order-notification-count?includeOrders=1", { cache: "no-store" }).catch(() => null)]);
      if (response.status === 404) { setHidden(true); return; }
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || "알림을 불러오지 못했습니다.");
      setHidden(false); setItems(body.items);
      const count = await countResponse?.json().catch(() => null);
      if (countResponse?.ok && Number.isInteger(count?.count) && count.count >= 0 && count.count <= 100) {
        setNewOrderCount(count.count); setLiveUpdates(count.liveUpdates === true);
        setNewOrders(Array.isArray(count.orders) ? count.orders : null);
        setError(Array.isArray(count.orders) ? "" : "새 주문 목록을 불러오지 못했습니다. 주문 관리에서 확인해 주세요.");
      } else {
        setNewOrderCount(null); setNewOrders(null); setError("새 주문 수를 불러오지 못했습니다. 기존 알림은 확인할 수 있습니다.");
      }
    } catch (cause) { setNewOrderCount(null); setNewOrders(null); setError(cause instanceof Error ? cause.message : "알림을 불러오지 못했습니다."); }
  };
  useOrderAutoRefresh(load, () => setError("알림을 불러오지 못했습니다."), liveUpdates);
  useEffect(() => { void load(); }, []);
  useEffect(() => { if (liveUpdates) return; const reload = () => void load(); window.addEventListener("company-notifications:reload", reload); return () => window.removeEventListener("company-notifications:reload", reload); }, [liveUpdates]);
  const act = async (id: string, action: "read" | "process" | "ignore") => {
    const item = items?.find(value => value.id === id); setBusy(id); setError("");
    try { const response = await fetch("/api/customer/store-notifications", { method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action, type: item?.notificationType }) }); const body = await response.json(); if (!response.ok) throw new Error(body.message); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "알림을 처리하지 못했습니다."); } finally { setBusy(null); }
  };
  if (hidden) return null;
  if (!items && !error) return <LoadingState label="매장 알림을 불러오는 중입니다." />;
  if (!items) return <ErrorState message={error} onRetry={load} />;
  const counts = Object.fromEntries(["new_store", "store_review_required", "store_profile_changed", "delivery_quantity_difference", "store_inquiry"].map(type => [type, items.filter(item => item.notificationType === type && !item.processedAt).length]));
  const noNotifications = newOrderCount === 0 && items.every(item => item.processedAt || item.notificationType === "new_order");
  if (compactEmpty && noNotifications && !error) return <p className="rounded-lg border bg-slate-50 px-3 py-2 text-sm text-slate-600" role="status">새 알림 없음</p>;
  return <section className="space-y-3 rounded-lg border bg-slate-50 p-3" aria-label="회사 알림"><div className="flex flex-wrap items-center gap-2"><h2 className="font-bold">회사 알림</h2>
    <span className="rounded-full bg-white px-2 py-1 text-xs font-bold">새 주문 {newOrderCount === null ? "조회 실패" : newOrderCount > 99 ? "99+" : newOrderCount}</span><span className="rounded-full bg-white px-2 py-1 text-xs font-bold">새 매장 {counts.new_store + counts.store_review_required}</span><span className="rounded-full bg-white px-2 py-1 text-xs font-bold">정보 변경 {counts.store_profile_changed}</span><span className="rounded-full bg-white px-2 py-1 text-xs font-bold">수량 차이 {counts.delivery_quantity_difference}</span><span className="rounded-full bg-white px-2 py-1 text-xs font-bold">문의 {counts.store_inquiry}</span></div>
    {error ? <Notice kind="error">{error}<Button className="ml-2 min-h-11" onClick={() => void load()} size="sm" variant="outline">다시 시도</Button></Notice> : null}
    {newOrders ? <div aria-label="새 주문 목록" role="region"><p className="maju-muted-label">주문 관리에서 확인하면 새 주문 목록에서 빠집니다. 최근 5건까지 표시합니다.</p>
      <NotificationList items={newOrders} titles={{ new_order: "새 주문" }} emptyMessage="확인할 새 주문이 없습니다." />
      <Link className="maju-button-secondary inline-flex min-h-11 items-center" href="/orders">주문 관리에서 확인</Link></div> : null}
    <NotificationList busyId={busy} canIgnore={item => item.notificationType === "store_profile_changed"} canProcess={item => !["delivery_quantity_difference", "store_inquiry"].includes(item.notificationType)} items={items.filter(item => item.notificationType !== "new_order")} processLabel="매출처에 반영" emptyMessage="다른 회사 알림이 없습니다."
    onIgnore={id => void act(id, "ignore")} onMarkRead={id => void act(id, "read")} onProcess={id => void act(id, "process")}
    titles={STORE_NOTIFICATION_TITLES} />
    {/* 12/28 대표 "문의한 내용은 어디서 보나": 문의 내용·전화는 리드 화면 맨 위 매장 문의에서. */}
    {items.some(item => item.notificationType === "store_inquiry") ? <Link className="maju-button-secondary inline-flex min-h-11 items-center" href="/leads#store-inquiries">문의 내용 보기{counts.store_inquiry ? ` · ${counts.store_inquiry}건` : ""}</Link> : null}</section>;
}
