"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { BottomSheet } from "../ui/mobile/bottom-sheet";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/state";

/** The caller supplies an audience-specific projection, never a company order to a store client. */
export function OrderListDetail({ audience, list, detail, title, onClose }: {
  audience: "company" | "store";
  list: ReactNode;
  detail: ReactNode;
  title: string;
  onClose: () => void;
}) {
  const [mobile, setMobile] = useState(false);
  const listFocus = useRef<HTMLElement | null>(null);
  const close = () => {
    onClose();
    if (listFocus.current?.isConnected) listFocus.current.focus();
  };
  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const update = () => setMobile(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return <div className={detail ? "grid min-w-0 gap-4 md:grid-cols-2" : "min-w-0"} data-order-audience={audience}>
    <div className="min-w-0" onFocusCapture={event => { if (event.target instanceof HTMLElement) listFocus.current = event.target; }}>{list}</div>
    {detail ? mobile
      ? <BottomSheet onClose={close} title={title}>{detail}</BottomSheet>
      : <section aria-label={title} className="maju-section-card min-w-0 self-start space-y-3" onKeyDown={event => { if (event.key === "Escape") close(); }}>
          <div className="flex items-center justify-between gap-2"><h2 className="font-bold">{title}</h2><Button className="min-h-11" onClick={close} variant="outline">닫기</Button></div>
          {detail}
        </section>
      : null}
  </div>;
}

export type StoreHistoryCard = { id: string; summary: ReactNode; detail: ReactNode };

export function StoreHistoryCards({ items }: { items: StoreHistoryCard[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = items.find(item => item.id === selectedId);
  return <OrderListDetail audience="store" detail={selected?.detail} onClose={() => setSelectedId(null)} title="주문 상세"
    list={items.length ? <ul className="space-y-3">{items.map(item => <li key={item.id}>
      <button aria-expanded={selectedId === item.id} className="maju-section-card min-h-11 w-full min-w-0 text-left" onClick={() => setSelectedId(item.id)} type="button">
        {item.summary}<span className="mt-3 block border-t border-slate-100 pt-3 font-semibold text-teal-800">주문 상세</span>
      </button>
    </li>)}</ul> : <EmptyState bare message="주문 내역이 없습니다." description="주문 링크에서 상품을 확인해 주세요." />} />;
}
