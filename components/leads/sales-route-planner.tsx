"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import type { KakaoMapMarker } from "@/components/kakao-address-map";
import { Button } from "@/components/ui/button";
import { MultiSelectMenu } from "@/components/ui/multi-select-menu";
import { STANDARD_LEAD_INDUSTRIES } from "@/domains/lead/industry-classification";

const KakaoAddressMap = dynamic(() => import("@/components/kakao-address-map").then((module) => module.KakaoAddressMap), {
  loading: () => <div className="grid h-80 place-items-center rounded-md border border-slate-200 text-sm text-slate-500">지도를 불러오는 중입니다.</div>,
  ssr: false
});

type Area = { area: string; dong: string; count: number };
type Visit = { leadId: string; order: number; name: string; address: string; dong: string; industry?: string; lat: number; lng: number; priority?: boolean; fromPrevMeters: number; sameSpotAsPrev: boolean };
type Preview = { available: number; skippedRecent: number; totalMeters: number; visits: Visit[] };

const km = (meters: number) => (meters >= 1000 ? `${(meters / 1000).toFixed(1)}km` : `${meters}m`);

/**
 * 영업 단가표 돌리기 동선(2026-12-14 대표: 동을 쪼개 하루 한 구역).
 * 구·동을 고르면 그 안의 리드(기거래 매장·최근 14일 안에 넣은 곳 제외)를 가까운 순으로 잇고,
 * 날짜·직원을 골라 보내면 그 직원 휴대폰 "가는 길 영업"에 순서대로 뜬다.
 */
type MapSelection = { area: string; dong: string; leadIds: string[]; endpoint: string };

export function SalesRoutePlanner({ mapSelection }: { mapSelection?: MapSelection } = {}) {
  const endpoint = mapSelection?.endpoint ?? "/api/leads/sales-route-plan";
  const [enabled, setEnabled] = useState(false);
  const [members, setMembers] = useState<Array<{ id: string; name: string }>>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [area, setArea] = useState(mapSelection?.area ?? "");
  const [dongs, setDongs] = useState<string[]>(mapSelection ? [mapSelection.dong] : []);
  const [industries, setIndustries] = useState<string[]>([]);
  // 배송 기사는 한 번에 많이 못 돈다(2026-12-15 대표) — 기본 10곳.
  const [limit, setLimit] = useState(10);
  const [date, setDate] = useState<"today" | "tomorrow">("tomorrow");
  const [memberId, setMemberId] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [monthStats, setMonthStats] = useState<Array<{ name: string; flyers: number; deliveries: number; days: number; flyersPerDay: number; deliveriesPerDay: number }>>([]);

  useEffect(() => {
    let alive = true;
    fetch(endpoint, { cache: "no-store" })
      .then(async (response) => (response.ok ? response.json() : null))
      .then((payload: { enabled?: boolean; members?: Array<{ id: string; name: string }>; areas?: Area[]; monthStats?: typeof monthStats } | null) => {
        if (!alive || !payload?.enabled) return;
        setEnabled(true);
        setMonthStats(payload.monthStats ?? []);
        setMembers(payload.members ?? []);
        setAreas(payload.areas ?? []);
        const top = [...(payload.areas ?? [])].sort((a, b) => b.count - a.count)[0];
        if (top && !mapSelection) setArea(top.area);
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [endpoint, mapSelection]);

  const areaNames = useMemo(() => Array.from(new Set(areas.map((a) => a.area))), [areas]);
  const dongOptions = useMemo(() => areas.filter((a) => a.area === area).map((a) => ({ value: a.dong, count: a.count })), [areas, area]);
  const industryOptions = useMemo(() => STANDARD_LEAD_INDUSTRIES.filter((name) => name !== "기타").map((value) => ({ value })), []);
  const mapMarkers = useMemo<KakaoMapMarker[]>(() => (preview?.visits ?? []).map((visit) => ({
    id: visit.leadId, label: String(visit.order), name: `${visit.order}. ${visit.name}`, address: visit.address, industry: visit.industry,
    lat: visit.lat, lng: visit.lng, tone: "lead", x: 50, y: 50
  })), [preview]);
  const pinNumbers = useMemo(() => new Map((preview?.visits ?? []).map((visit) => [visit.leadId, visit.order])), [preview]);
  const routePath = useMemo(() => (preview?.visits ?? []).map((visit) => ({ lat: visit.lat, lng: visit.lng })), [preview]);

  if (!enabled) return null;

  async function post(body: Record<string, unknown>) {
    const response = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.message || "처리하지 못했습니다.");
    return payload;
  }

  async function makePreview() {
    setBusy(true); setMessage(""); setPreview(null);
    try { setPreview(await post({ action: "preview", area, dongs, industries, limit, mapLeadIds: mapSelection?.leadIds }) as Preview); }
    catch (error) { setMessage(error instanceof Error ? error.message : "동선을 만들지 못했습니다."); }
    finally { setBusy(false); }
  }

  async function send() {
    if (!preview) return;
    setBusy(true); setMessage("");
    try {
      const result = await post({ action: "create", date, memberId, leadIds: preview.visits.map((v) => v.leadId) }) as { added: number; skipped: number };
      const who = members.find((m) => m.id === memberId)?.name ?? "직원";
      setMessage(`${who} 휴대폰의 ${date === "today" ? "오늘" : "내일"} 가는 길 영업에 ${result.added}곳을 넣었습니다.${result.skipped ? ` (이미 들어 있던 ${result.skipped}곳 제외)` : ""}`);
      setPreview(null);
    } catch (error) { setMessage(error instanceof Error ? error.message : "보내지 못했습니다."); }
    finally { setBusy(false); }
  }

  const selectClass = "h-11 rounded-md border border-slate-300 bg-white px-2 text-sm font-semibold text-slate-900 sm:h-9";
  return <section aria-label="영업 동선 만들기" className="space-y-3 rounded-md border border-slate-200 bg-white p-3">
    <div>
      <p className="text-sm font-semibold text-slate-900">영업 동선 만들기 (단가표 돌리기)</p>
      <p className="text-xs text-slate-500">동을 고르면 가까운 순서로 잇습니다. 리드 목록에서 ★로 지정한 곳은 먼저 넣고 먼저 갑니다. 기거래 매장과 최근 14일 안에 넣은 곳은 뺍니다.</p>
    </div>
    <div className="flex flex-wrap items-end gap-2">
      {mapSelection ? <p className="text-sm font-semibold">{area} {mapSelection.dong} · 지도에서 선택한 리드 {mapSelection.leadIds.length}곳</p> : <>
      <label className="grid gap-1 text-xs font-semibold text-slate-600">구
        <select aria-label="구" className={selectClass} onChange={(event) => { setArea(event.target.value); setDongs([]); setPreview(null); }} value={area}>
          {areaNames.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      <div className="grid min-w-40 gap-1 text-xs font-semibold text-slate-600">동
        <MultiSelectMenu allLabel="동 고르기" label="동" onChange={(next) => { setDongs(next); setPreview(null); }} options={dongOptions} selected={dongs} />
      </div>
      </>}
      <div className="grid min-w-40 gap-1 text-xs font-semibold text-slate-600">업종
        <MultiSelectMenu allLabel="업종 전체" label="업종" onChange={(next) => { setIndustries(next); setPreview(null); }} options={industryOptions} selected={industries} />
      </div>
      <label className="grid gap-1 text-xs font-semibold text-slate-600">하루 곳수
        <select aria-label="하루 곳수" className={selectClass} onChange={(event) => setLimit(Number(event.target.value))} value={limit}>
          {[5, 10, 15, 20, 30].map((n) => <option key={n} value={n}>{n}곳</option>)}
        </select>
      </label>
      <Button disabled={busy || !dongs.length} onClick={() => void makePreview()} size="sm" type="button">동선 미리보기</Button>
    </div>
    {preview ? <div className="space-y-2">
      <p className="text-sm text-slate-700">{preview.visits.length}곳 · 이동 약 {km(preview.totalMeters)} (직선 기준){preview.skippedRecent ? ` · 최근 넣은 ${preview.skippedRecent}곳 제외` : ""}{preview.available > preview.visits.length ? ` · 남은 ${preview.available - preview.visits.length}곳은 다음 날` : ""}</p>
      <div className="grid gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="h-80 min-w-0 overflow-hidden rounded-md border border-slate-200">
        <KakaoAddressMap mapClassName="h-full w-full rounded-none border-0" markers={mapMarkers} pinNumbers={pinNumbers} routePath={routePath} showList={false} />
      </div>
      <ol className="max-h-80 space-y-1 overflow-y-auto rounded-md border border-slate-200 p-2 text-sm">
        {preview.visits.map((visit) => <li className="flex gap-2" key={visit.leadId}>
          <span className="w-6 shrink-0 text-right tabular-nums text-slate-500">{visit.order}</span>
          <span className="min-w-0 flex-1"><span className="font-semibold text-slate-900">{visit.priority ? "★ " : ""}{visit.name}</span> <span className="text-xs text-slate-500">{[visit.industry, visit.dong, visit.address].filter(Boolean).join(" · ")}</span></span>
          <span className="shrink-0 text-xs text-slate-500">{visit.order === 1 ? "출발" : visit.sameSpotAsPrev ? "같은 건물" : `+${km(visit.fromPrevMeters)}`}</span>
        </li>)}
      </ol>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-xs font-semibold text-slate-600">날짜
          <select aria-label="날짜" className={selectClass} onChange={(event) => setDate(event.target.value === "today" ? "today" : "tomorrow")} value={date}>
            <option value="today">오늘</option><option value="tomorrow">내일</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold text-slate-600">보낼 직원
          <select aria-label="보낼 직원" className={selectClass} onChange={(event) => setMemberId(event.target.value)} value={memberId}>
            <option value="">고르기</option>{members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
          </select>
        </label>
        <Button disabled={busy || !memberId || !preview.visits.length} onClick={() => void send()} size="sm" type="button">이 동선 보내기</Button>
      </div>
    </div> : null}
    {message ? <p className="text-sm font-semibold text-slate-800" role="status">{message}</p> : null}
    {/* 12/15 대표: 정량을 정해 보내기보다 직원이 상황 따라 넣고, 한 달 평균으로 본다(배송이 적은 날은 더 돌 수 있음). */}
    <details className="rounded-md border border-slate-200 p-2" data-testid="sales-month-stats">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between text-sm font-semibold text-slate-900"><span>직원별 이번 달 · 전단 넣음과 배송</span><span className="text-xs text-slate-500">{monthStats.length}명</span></summary>
      {monthStats.length ? <ul className="mt-2 divide-y text-sm">{monthStats.map((row) => <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2" key={row.name}>
        <span className="font-semibold text-slate-900">{row.name}</span>
        <span className="text-slate-700">전단 {row.flyers}곳 · 하루 평균 {row.flyersPerDay}곳 · 배송 하루 평균 {row.deliveriesPerDay}곳 · {row.days}일</span>
      </li>)}</ul> : <p className="mt-2 text-xs text-slate-500">이번 달 기록이 아직 없습니다. 기사가 휴대폰 [넣고 옴]을 누르면 여기에 쌓입니다.</p>}
    </details>
  </section>;
}
