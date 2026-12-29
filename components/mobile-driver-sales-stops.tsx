"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import type { KakaoMapMarker } from "@/components/kakao-address-map";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import { Button, buttonClass } from "@/components/ui/button";

const KakaoAddressMap = dynamic(() => import("@/components/kakao-address-map").then((module) => module.KakaoAddressMap), {
  loading: () => <div className="grid h-[300px] place-items-center text-xs font-semibold text-slate-500">지도를 불러오는 중입니다.</div>,
  ssr: false
});

type Stop = { id: string; leadId: string; order: number; status: string; name: string; address: string; lat?: number; lng?: number };
type Nearby = { leadId: string; name: string; address: string; distanceM: number; starred: boolean; recent?: boolean; lat: number; lng: number };
const movedMeters = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => Math.hypot((a.lat - b.lat) * 111_000, (a.lng - b.lng) * 88_000);
const reasons = [["closed", "문이 닫혀 있음"], ["moved_or_closed", "폐업·이전함"], ["refused", "받지 않음"], ["no_time", "시간이 없어 못 들름"]] as const;

export function MobileDriverSalesStops({ enabled, undoEnabled = false }: { enabled: boolean; undoEnabled?: boolean }) {
  const [stops, setStops] = useState<Stop[]>([]);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [handed, setHanded] = useState<Record<string, boolean>>({});
  const [undo, setUndo] = useState<{ completedAt: string; stop: Stop } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showMap, setShowMap] = useState(false);
  // 2026-12-15: 내 위치(GPS)를 지도에 표시하고, 넣고 옴을 누른 곳 좌표를 함께 남긴다. 허용하지 않으면 위치 없이 그대로 동작.
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [nearby, setNearby] = useState<Nearby[]>([]);
  const [doneToday, setDoneToday] = useState(0);
  const [locationDenied, setLocationDenied] = useState(false);
  const lastFetch = useRef<{ lat: number; lng: number } | null>(null);
  const [canStar, setCanStar] = useState(true);

  // 12/15 대표: 정량을 미리 보내지 않고, 지금 위치 근처를 가까운 순으로 보여 주며 넣은 곳만 바로 기록한다.
  async function load(here: { lat: number; lng: number } | null) {
    if (here) lastFetch.current = here;
    const response = await fetchWithTimeout(`/api/mobile/driver-sales-stops${here ? `?nearby=1&lat=${here.lat.toFixed(6)}&lng=${here.lng.toFixed(6)}` : ""}`, { cache: "no-store" }, 15000);
    const payload = response?.ok ? await response.json().catch(() => null) as { stops?: Stop[]; nearby?: Nearby[]; doneToday?: number } | null : null;
    if (!payload) { setMessage("가는 길 영업을 불러오지 못했습니다."); return; }
    setStops((payload.stops || []).filter((stop) => stop.status === "planned" || stop.status === "arrived"));
    setNearby(payload.nearby || []);
    setDoneToday(payload.doneToday ?? 0);
  }
  useEffect(() => {
    if (!enabled) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) { setLocationDenied(true); void load(null).finally(() => setLoaded(true)); return; }
    let first = true;
    const id = navigator.geolocation.watchPosition((position) => {
      const here = { lat: position.coords.latitude, lng: position.coords.longitude };
      setMe(here); setLocationDenied(false);
      // 처음 한 번, 그 뒤에는 100m 넘게 움직였을 때만 근처 목록을 다시 받는다.
      if (first || !lastFetch.current || movedMeters(here, lastFetch.current) > 100) { first = false; void load(here).finally(() => setLoaded(true)); }
    }, () => { setLocationDenied(true); if (first) { first = false; void load(null).finally(() => setLoaded(true)); } }, { enableHighAccuracy: true, maximumAge: 15_000, timeout: 20_000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [enabled]);
  useEffect(() => () => { if (undoTimer.current) clearTimeout(undoTimer.current); }, []);
  const mapMarkers = useMemo<KakaoMapMarker[]>(() => [
    ...stops.filter((stop) => stop.lat !== undefined && stop.lng !== undefined).map((stop) => ({
      id: stop.id, label: String(stop.order), name: `${stop.order}. ${stop.name}`, address: stop.address, lat: stop.lat, lng: stop.lng, tone: "lead" as const, x: 50, y: 50 })),
    ...(me ? [{ id: "me", label: "나", name: "내 위치", address: "", lat: me.lat, lng: me.lng, tone: "vehicle" as const, vehicleIcon: "person" as const, x: 50, y: 50 }] : [])
  ], [stops, me]);
  const pinNumbers = useMemo(() => new Map(stops.map((stop) => [stop.id, stop.order])), [stops]);
  const routePath = useMemo(() => [...(me ? [me] : []), ...stops.flatMap((stop) => (stop.lat !== undefined && stop.lng !== undefined ? [{ lat: stop.lat, lng: stop.lng }] : []))], [stops, me]);

  if (!enabled || !loaded) return null;
  // 12/15 대표 "영업 동선 화면은 어디?": 보낸 동선이 없을 때도 자리를 보여 준다(PC 리드 화면 → 영업 동선 만들기 → 보내기).
  const nearbySection = <section aria-label="지금 근처 영업" className="mobile-card space-y-2 rounded-lg border p-3">
    <div className="flex items-center justify-between gap-2">
      <p className="text-sm font-black">지금 근처 · 전단 넣을 곳</p>
      <span className="text-xs font-bold text-teal-700">오늘 넣음 {doneToday}곳</span>
    </div>
    {locationDenied && !me ? <p className="mobile-muted text-xs">위치를 허용하면 지금 근처 매장이 가까운 순으로 뜹니다.</p> : null}
    {me && !nearby.length ? <p className="mobile-muted text-xs">1km 안에 넣을 매장이 없습니다(최근 14일 안에 넣은 곳 제외). 움직이면 다시 찾습니다.</p> : null}
    {nearby.length ? <ul className="space-y-2">{nearby.map((item) => <li className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2" key={item.leadId}>
      {canStar ? <Button aria-label={item.starred ? `${item.name} 팔로업 해제` : `${item.name} 팔로업 ★`} aria-pressed={item.starred}
        className={`shrink-0 text-xl ${item.starred ? "text-amber-500" : "text-slate-300"}`}
        disabled={busy === `star:${item.leadId}`} onClick={() => void toggleStar(item)} size="icon" type="button" variant="ghost">★</Button> : null}
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-slate-900">{!canStar && item.starred ? "★ " : ""}{item.name}</span>
        <span className="block truncate text-xs text-slate-500">{item.distanceM}m{item.recent ? " · 최근 넣음" : ""} · {item.address}</span></span>
      <Button disabled={Boolean(busy)} onClick={() => void putNearby(item)} size="touch" type="button">{busy === item.leadId ? "저장 중…" : "넣고 옴"}</Button>
    </li>)}</ul> : null}
  </section>;
  async function finish(stop: Stop, outcome: "completed" | "closed" | "moved_or_closed" | "refused" | "no_time") {
    setBusy(stop.id); setMessage("");
    const response = await fetchWithTimeout("/api/mobile/driver-sales-stops", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stopId: stop.id, outcome, ...(me ? { latitude: me.lat, longitude: me.lng } : {}), handedToOwner: handed[stop.id] === true }) }, 15000).catch(() => null);
    setBusy("");
    if (!response?.ok) { setMessage("저장하지 못했습니다. 연결을 확인하고 다시 밀어주세요."); return; }
    const payload = await response.json().catch(() => null) as { completedAt?: string } | null;
    setStops((current) => current.filter((item) => item.id !== stop.id));
    setMessage(outcome === "completed" ? `“${stop.name}” 넣고 옴으로 기록했습니다.` : "못 넣은 이유를 기록했습니다.");
    if (undoEnabled && payload?.completedAt) {
      if (undoTimer.current) clearTimeout(undoTimer.current);
      setUndo({ completedAt: payload.completedAt, stop });
      undoTimer.current = setTimeout(() => setUndo(null), 5_001);
    }
  }

  // 12/15 대표: 영업하는 매장은 ★로 표시해 두면 팔로업이 쉽다. ★은 PC 리드 화면과 같은 회사 공용 즐겨찾기다.
  async function toggleStar(item: Nearby) {
    setBusy(`star:${item.leadId}`);
    const response = await fetchWithTimeout(`/api/leads/${encodeURIComponent(item.leadId)}/favorite`, { method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ starred: !item.starred }) }, 8000).catch(() => null);
    setBusy("");
    if (response?.status === 403 || response?.status === 404) { setCanStar(false); return; }
    if (!response?.ok) { setMessage("★을 바꾸지 못했습니다. 다시 눌러 주세요."); return; }
    setNearby((current) => current.map((row) => row.leadId === item.leadId ? { ...row, starred: !item.starred } : row)
      .sort((a, b) => Number(b.starred) - Number(a.starred) || a.distanceM - b.distanceM));
  }

  async function putNearby(item: Nearby) {
    setBusy(item.leadId); setMessage("");
    const response = await fetchWithTimeout("/api/mobile/driver-sales-stops", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ leadId: item.leadId, outcome: "completed", ...(me ? { latitude: me.lat, longitude: me.lng } : {}) }) }, 12000);
    setBusy("");
    if (!response?.ok) { setMessage("저장하지 못했습니다. 연결을 확인하고 다시 눌러 주세요."); return; }
    setNearby((current) => current.filter((row) => row.leadId !== item.leadId));
    setDoneToday((count) => count + 1);
    setMessage(`“${item.name}” 넣고 옴으로 기록했습니다.`);
  }

  async function undoLast() {
    if (!undo) return;
    const response = await fetchWithTimeout("/api/mobile/driver-route-actions", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stopId: undo.stop.id, completedAt: undo.completedAt }) }, 8000).catch(() => null);
    if (!response?.ok) { setUndo(null); setMessage("5초가 지나 되돌릴 수 없습니다."); return; }
    setStops((current) => [...current, undo.stop].sort((a, b) => a.order - b.order));
    setUndo(null); setMessage("방금 처리를 되돌렸습니다.");
  }

  // 2026-12-14 대표: 기사가 휴대폰을 켜면 카카오퀵처럼 다음 들를 곳이 바로 보이고, 보통은 "넣고 옴" 한 번으로 끝난다.
  const [next, ...rest] = stops;
  const mapLink = (stop: Stop) => stop.lat !== undefined && stop.lng !== undefined
    ? `https://map.kakao.com/link/to/${encodeURIComponent(stop.name)},${stop.lat},${stop.lng}`
    : `https://map.kakao.com/link/search/${encodeURIComponent(stop.address || stop.name)}`;
  const notDone = (stop: Stop) => <details className="mt-1"><summary className="min-h-11 cursor-pointer content-center text-xs font-bold text-slate-600">못 넣음</summary><div className="grid grid-cols-2 gap-2">{reasons.map(([value, label]) => <Button className="text-xs" size="touch" variant="outline" disabled={Boolean(busy)} key={value} onClick={() => void finish(stop, value)} type="button">{label}</Button>)}</div></details>;

  return <section aria-label="가는 길 영업" className="space-y-3">
    {nearbySection}
    {next ? <>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-black text-teal-700">보낸 동선 · 남은 {stops.length}곳</p>
        <Button aria-pressed={showMap} onClick={() => setShowMap((value) => !value)} size="touch" type="button" variant="outline">{showMap ? "지도 닫기" : "지도 보기"}</Button>
      </div>
      {showMap ? <div className="h-[300px] overflow-hidden rounded-lg border border-slate-200">
        <KakaoAddressMap focusedMarkerId={next.id} mapClassName="h-full w-full rounded-none border-0" markers={mapMarkers} pinNumbers={pinNumbers} routePath={routePath} showList={false} />
      </div> : null}
      <article className="rounded-lg border border-teal-400 bg-teal-50 p-3">
        <p className="text-xs font-black text-teal-700">다음 들를 곳 · {next.order}번</p>
        <p className="mt-1 text-lg font-black text-slate-950">{next.name}</p>
        <p className="mt-1 text-sm font-semibold text-slate-600">{next.address}</p>
        <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
          <Button disabled={busy === next.id} onClick={() => void finish(next, "completed")} size="lg" type="button">{busy === next.id ? "저장 중…" : "넣고 옴"}</Button>
          <a className={buttonClass({ size: "lg", variant: "outline" })} href={mapLink(next)} rel="noreferrer" target="_blank">길안내</a>
        </div>
        <label className="mt-2 flex min-h-11 items-center gap-2 text-sm font-bold"><input checked={handed[next.id] === true} onChange={(event) => setHanded((current) => ({ ...current, [next.id]: event.target.checked }))} type="checkbox" />사장님·직원께 직접 드림</label>
        {notDone(next)}
      </article>
      {rest.length ? <ol className="space-y-2">{rest.map((stop) => <li className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2" key={stop.id}>
        <span className="w-6 shrink-0 text-right text-xs font-bold text-slate-500">{stop.order}</span>
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-slate-900">{stop.name}</span><span className="block truncate text-xs text-slate-500">{stop.address}</span></span>
        <Button disabled={Boolean(busy)} onClick={() => void finish(stop, "completed")} size="touch" type="button" variant="outline">넣고 옴</Button>
      </li>)}</ol> : null}
    </> : null}
    {undo ? <div aria-live="assertive" className="flex items-center justify-between rounded-lg bg-slate-950 px-3 py-2 text-xs font-bold text-white"><span>저장했습니다 · 5초 안에 되돌릴 수 있어요.</span><button className="min-h-10 rounded-lg bg-white px-3 text-slate-950" onClick={() => void undoLast()} type="button">되돌리기</button></div> : null}
    {message ? <p aria-live="polite" className="text-xs font-bold text-teal-700">{message}</p> : null}
  </section>;
}
