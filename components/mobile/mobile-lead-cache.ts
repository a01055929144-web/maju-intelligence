"use client";

import type { PermitLeadItem } from "@/lib/store";

// 12/26 대표 "모바일이 버벅거린다": 하단 탭(오늘·지도·리드·기록)을 오갈 때 리드를 처음부터 다시 기다리지 않게,
// 받아 둔 목록을 조건별로 기억한다(같은 앱 안 이동 동안만 — 새로 고침하면 사라짐). [오늘] 화면에서 미리 받아 둔다.
export const MOBILE_LEAD_SCOPE_STORAGE_KEY = "maju:mobile-lead-scope:v1";

type Entry = { leads: PermitLeadItem[]; regionOptions: string[] };
const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<Entry>>();

/** "서울특별시 강남구 …" → "서울 강남구"(지역 고르기 칸과 같은 이름). */
export function mobileSigunguLabel(address?: string | null) {
  const tokens = (address || "").trim().split(/\s+/);
  if (tokens.length < 2) return "";
  return `${tokens[0].replace(/(특별자치시|특별자치도|특별시|광역시|도)$/, "")} ${tokens[1]}`;
}

export function mobileLeadScopeParams(scope: { region: string; industry: string }) {
  const params = new URLSearchParams({ excludeExcluded: "true" });
  if (scope.region) params.append("region", scope.region);
  if (scope.industry) params.append("industry", scope.industry);
  return params;
}

export function readMobileLeadCache(key: string) {
  return cache.get(key) || null;
}

/** 목록(점수 상위)과 [진행 중] 리드(영업 지역 밖·점수 낮아도)를 함께 받아 합친다. 같은 조건 요청은 하나로 묶는다. */
export function fetchMobileLeads(params: URLSearchParams): Promise<Entry> {
  const key = params.toString();
  const running = inflight.get(key);
  if (running) return running;
  const task = (async () => {
    const [listResponse, activeResponse] = await Promise.all([
      fetch(`/api/leads/permits?${params}`, { cache: "no-store" }),
      fetch("/api/leads/permits?workflow=active", { cache: "no-store" }).catch(() => null)
    ]);
    const payload = await listResponse.json().catch(() => null) as { leads?: PermitLeadItem[]; message?: string } | null;
    if (!listResponse.ok) throw new Error(payload?.message || "리드를 불러오지 못했습니다.");
    const activePayload = activeResponse?.ok ? await activeResponse.json().catch(() => null) as { leads?: PermitLeadItem[] } | null : null;
    const seen = new Set<string>();
    // [진행 중]은 영업 지역 밖도 받아 오므로, 지금 고른 지역·업종에 맞는 것만 더한다.
    const region = params.get("region") || "";
    const industry = params.get("industry") || "";
    const active = (activePayload?.leads || []).filter((lead) => (!region || mobileSigunguLabel(lead.address) === region) && (!industry || lead.industryPrimary === industry));
    const leads = [...(payload?.leads || []), ...active].filter((lead) => (seen.has(lead.id) ? false : (seen.add(lead.id), true)));
    const regionOptions = Array.from(new Set(leads.map((lead) => mobileSigunguLabel(lead.address)).filter(Boolean))).sort((a, b) => a.localeCompare(b, "ko"));
    const entry = { leads, regionOptions };
    cache.set(key, entry);
    if (cache.size > 4) cache.delete(cache.keys().next().value as string);
    return entry;
  })().finally(() => inflight.delete(key));
  inflight.set(key, task);
  return task;
}

/** [오늘] 화면에서 쉬는 틈에 리드를 미리 받아 둔다(이미 있으면 안 받음). */
export function prefetchMobileLeads() {
  if (typeof window === "undefined") return;
  let scope = { industry: "", region: "" };
  try {
    const saved = JSON.parse(window.localStorage.getItem(MOBILE_LEAD_SCOPE_STORAGE_KEY) || "null") as { region?: unknown; industry?: unknown } | null;
    scope = { industry: typeof saved?.industry === "string" ? saved.industry : "", region: typeof saved?.region === "string" ? saved.region : "" };
  } catch { /* 저장 값이 깨졌으면 전체로 받는다. */ }
  const params = mobileLeadScopeParams(scope);
  if (cache.has(params.toString())) return;
  void fetchMobileLeads(params).catch(() => null);
}
