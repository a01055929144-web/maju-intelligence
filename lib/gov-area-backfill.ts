import { fetchGovAreaRows, isGovRestaurantApiConfigured } from "@/lib/gov-restaurant";
import { geocodeAddress } from "@/lib/kakao-address-geocode";
import { lookupAdministrativeDong } from "@/lib/kakao-region-dong";
import { getGovAreaCodes, type GovDataset } from "@/lib/gov-area-scan";
import { getCompanySalesAdministrativeAreas, ingestPermitLeadRows, isProductionStoreConfigured, supabaseRequest } from "@/lib/store";

/**
 * 12/28 대표 "평택 전체 채우기": 영업 지역을 처음 정한 회사는 자동 수집(최근 2주 변경분)만으로는 리드가 거의 없다.
 * 영업 지역마다 '영업 중' 매장 전체를 페이지 단위로 이어받아 채운다. 진행은 lead_sync_runs(metadata.kind=area_backfill)에 남긴다.
 * 일반 수집과 커서가 섞이지 않게 metadata.dataset을 'area_backfill'로 둔다(일반 수집은 데이터셋 이름으로 이전 실행을 찾음).
 * 공용 매장 원장(shared_business_places)으로 옮기기 전 단계 — 회사 상태값은 기존 적재 규칙대로 덮어쓰지 않는다.
 */
export const BACKFILL_DATASETS: readonly GovDataset[] = ["general_restaurants", "rest_cafes"];
const PAGE_SIZE = 100;
const REQUEST_TIMEOUT_MS = 15_000;

export type BackfillCursor = { page: number; totalPages: number | null; done: boolean; rows: number; timeouts: number };
type CursorMap = Record<string, BackfillCursor>;

export function nextBackfillTask(codes: readonly string[], cursors: CursorMap) {
  for (const dataset of BACKFILL_DATASETS) for (const code of codes) {
    const key = `${dataset}:${code}`;
    const cursor = cursors[key];
    if (!cursor?.done) return { key, dataset, code, page: cursor?.page || 1 };
  }
  return null;
}

export function backfillProgress(codes: readonly string[], cursors: CursorMap) {
  const keys = BACKFILL_DATASETS.flatMap((dataset) => codes.map((code) => `${dataset}:${code}`));
  const done = keys.filter((key) => cursors[key]?.done).length;
  const pages = keys.reduce((sum, key) => sum + Math.max(0, (cursors[key]?.page || 1) - 1), 0);
  const totalPages = keys.reduce((sum, key) => sum + (cursors[key]?.totalPages || 0), 0);
  return { done, total: keys.length, pages, totalPages, rows: keys.reduce((sum, key) => sum + (cursors[key]?.rows || 0), 0) };
}

async function readCursors(companyId: string, codes: readonly string[]): Promise<CursorMap> {
  const rows = await supabaseRequest<Array<{ metadata: { kind?: string; cursors?: CursorMap; codes?: string[] } | null }>>(
    `lead_sync_runs?select=metadata&company_id=eq.${encodeURIComponent(companyId)}&source=eq.gov&metadata->>kind=eq.area_backfill&order=started_at.desc&limit=1`
  ).catch(() => []);
  const saved = rows[0]?.metadata?.cursors || {};
  // 영업 지역이 바뀌면 남아 있는 지역 커서만 이어 쓴다(새 지역은 1페이지부터).
  return Object.fromEntries(Object.entries(saved).filter(([key]) => codes.includes(key.split(":")[1] || "")));
}

export async function runCompanyAreaBackfill(companyId: string, deadlineAt: number) {
  const startedAt = new Date().toISOString();
  const salesAreas = await getCompanySalesAdministrativeAreas(companyId);
  const { codes } = getGovAreaCodes(salesAreas);
  if (!codes.length) return { companyId, skipped: "no_sales_area" as const };
  const cursors = await readCursors(companyId, codes);
  if (!nextBackfillTask(codes, cursors)) return { companyId, skipped: "done" as const, progress: backfillProgress(codes, cursors) };
  let fetched = 0; let inserted = 0; let updated = 0; let pages = 0; let error: string | null = null;
  for (let task = nextBackfillTask(codes, cursors); task && Date.now() + REQUEST_TIMEOUT_MS + 5_000 < deadlineAt; task = nextBackfillTask(codes, cursors)) {
    const cursor: BackfillCursor = cursors[task.key] || { page: 1, totalPages: null, done: false, rows: 0, timeouts: 0 };
    try {
      const result = await fetchGovAreaRows({ dataset: task.dataset, areaCode: task.code, startPage: task.page, maxPages: 1, pageSize: PAGE_SIZE,
        activeOnly: true, timeoutMs: REQUEST_TIMEOUT_MS, retry: false });
      pages += 1;
      if (result.rows.length) {
        const ingest = await ingestPermitLeadRows(companyId, result.rows, { source: "gov_restaurant_api" });
        fetched += result.rows.length; inserted += ingest.inserted; updated += ingest.updated;
      }
      cursors[task.key] = { page: result.nextPage || task.page + 1, totalPages: result.totalPages || cursor.totalPages, done: !result.nextPage || !result.rows.length,
        rows: cursor.rows + result.rows.length, timeouts: 0 };
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      const timeouts = cursor.timeouts + 1;
      // 같은 페이지가 3번 연속 늦으면 그 지역·데이터셋은 일반 수집에 맡기고 넘어간다(다른 지역을 막지 않게).
      cursors[task.key] = { ...cursor, timeouts, done: timeouts >= 3 };
      error = message.slice(0, 200);
      break;
    }
  }
  const progress = backfillProgress(codes, cursors);
  await supabaseRequest("lead_sync_runs", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify([{
    company_id: companyId, source: "gov", trigger: "cron", started_at: startedAt, finished_at: new Date().toISOString(),
    status: error && !pages ? "error" : "success", fetched_count: fetched, inserted_count: inserted, updated_count: updated,
    error_message: error, metadata: { kind: "area_backfill", dataset: "area_backfill", codes, cursors, progress, pages }
  }]) }).catch(() => undefined);
  return { companyId, pages, fetched, inserted, updated, progress, error };
}

/** 12/29: 카카오 한 번이 늦으면 cron 전체가 60초를 넘겨 끊겼다 → 주소 검색 한 번은 4초, 지역명 대체 검색까지 합쳐 6초에서 자른다. */
const timedFetch: typeof fetch = (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(4_000) });
async function geocodeForBackfill(address: string) {
  return Promise.race([
    geocodeAddress(trimAddressForGeocode(address), timedFetch).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 6_000))
  ]);
}

/**
 * 12/29: 인허가 주소 뒤의 호수·건물명(", 203,204호 (외1필지 …")가 붙으면 카카오 주소 검색이 못 찾는다 → 도로명+건물번호까지만.
 */
export function trimAddressForGeocode(address: string) {
  const head = address.split(",")[0].replace(/\s*\(.*$/, "").trim();
  return head.length >= 6 ? head : address.trim();
}

/**
 * 12/28 대표 "리드에는 나오는데 지도에는 안 보임": 공공데이터(1741000)에는 좌표가 없어 첫 채우기 리드 1.1만 곳이 모두 좌표 없음.
 * 좌표 없는 리드 주소를 카카오 주소 검색으로 좌표화한다. id 순서 커서로 이어 가므로 못 찾은 주소가 앞을 막지 않는다.
 */
const GEOCODE_CONCURRENCY = 8;
const GEOCODE_BATCH = 400;
export async function fillCompanyLeadCoordinates(companyId: string, deadlineAt: number) {
  if (!process.env.KAKAO_REST_KEY) return { companyId, geocoded: 0, skipped: "no_kakao_key" as const };
  const state = await supabaseRequest<Array<{ metadata: { cursor?: string } | null }>>(
    `lead_sync_runs?select=metadata&company_id=eq.${encodeURIComponent(companyId)}&source=eq.gov&metadata->>kind=eq.lead_geocode&order=started_at.desc&limit=1`
  ).catch(() => []);
  let cursor = state[0]?.metadata?.cursor || "00000000-0000-0000-0000-000000000000";
  const startedAt = new Date().toISOString();
  let geocoded = 0; let missed = 0; let scanned = 0; let wrapped = false;
  while (Date.now() + 8_000 < deadlineAt) {
    const rows = await supabaseRequest<Array<{ id: string; address: string | null }>>(
      `business_permit_leads?select=id,address&company_id=eq.${encodeURIComponent(companyId)}&latitude=is.null&address=not.is.null&merged_into_lead_id=is.null&id=gt.${cursor}&order=id.asc&limit=${GEOCODE_BATCH}`
    ).catch(() => []);
    if (!rows.length) {
      if (wrapped || cursor.startsWith("00000000-0000-0000")) break;
      cursor = "00000000-0000-0000-0000-000000000000"; wrapped = true; continue;
    }
    let next = 0;
    await Promise.all(Array.from({ length: GEOCODE_CONCURRENCY }, async () => {
      while (next < rows.length && Date.now() + 5_000 < deadlineAt) {
        const row = rows[next++];
        scanned += 1;
        const point = row.address ? await geocodeForBackfill(row.address) : null;
        if (!point) { missed += 1; continue; }
        await supabaseRequest(`business_permit_leads?id=eq.${row.id}&company_id=eq.${encodeURIComponent(companyId)}&latitude=is.null`, {
          method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ latitude: point.lat, longitude: point.lng })
        }).then(() => { geocoded += 1; }).catch(() => undefined);
      }
    }));
    cursor = rows[Math.max(0, Math.min(next, rows.length) - 1)].id;
    if (next < rows.length) break; // 시간 다 씀
  }
  if (scanned) await supabaseRequest("lead_sync_runs", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify([{
    company_id: companyId, source: "gov", trigger: "cron", started_at: startedAt, finished_at: new Date().toISOString(), status: "success",
    fetched_count: scanned, updated_count: geocoded, metadata: { kind: "lead_geocode", dataset: "lead_geocode", cursor, geocoded, missed }
  }]) }).catch(() => undefined);
  return { companyId, geocoded, missed, scanned };
}

/**
 * 12/29: 좌표 있는 리드에 행정동(administrative_dong)을 채운다(카카오 좌표→행정동). id 커서로 이어 가기.
 * 칸이 아직 없으면(DB 승인 전) 첫 저장에서 멈춘다.
 */
export async function fillCompanyLeadDong(companyId: string, deadlineAt: number) {
  if (!process.env.KAKAO_REST_KEY) return { companyId, filled: 0, skipped: "no_kakao_key" as const };
  const state = await supabaseRequest<Array<{ metadata: { cursor?: string } | null }>>(
    `lead_sync_runs?select=metadata&company_id=eq.${encodeURIComponent(companyId)}&source=eq.gov&metadata->>kind=eq.lead_dong&order=started_at.desc&limit=1`
  ).catch(() => []);
  let cursor = state[0]?.metadata?.cursor || "00000000-0000-0000-0000-000000000000";
  const startedAt = new Date().toISOString();
  let filled = 0; let missed = 0; let scanned = 0; let columnMissing = false; let wrapped = false;
  while (!columnMissing && Date.now() + 8_000 < deadlineAt) {
    const rows = await supabaseRequest<Array<{ id: string; latitude: number; longitude: number }>>(
      `business_permit_leads?select=id,latitude,longitude&company_id=eq.${encodeURIComponent(companyId)}&administrative_dong=is.null&latitude=not.is.null&merged_into_lead_id=is.null&id=gt.${cursor}&order=id.asc&limit=${GEOCODE_BATCH}`
    ).catch((error) => { if (String(error).includes("administrative_dong")) columnMissing = true; return []; });
    if (!rows.length) {
      // 12/29: 끝까지 갔으면 처음부터 한 번 더(카카오 일시 실패로 빠진 행 다시 시도).
      if (wrapped || cursor.startsWith("00000000-0000-0000")) break;
      cursor = "00000000-0000-0000-0000-000000000000"; wrapped = true; continue;
    }
    let next = 0;
    await Promise.all(Array.from({ length: GEOCODE_CONCURRENCY }, async () => {
      while (next < rows.length && Date.now() + 5_000 < deadlineAt) {
        const row = rows[next++];
        scanned += 1;
        const dong = await lookupAdministrativeDong(Number(row.latitude), Number(row.longitude));
        if (!dong) { missed += 1; continue; }
        await supabaseRequest(`business_permit_leads?id=eq.${row.id}&company_id=eq.${encodeURIComponent(companyId)}&administrative_dong=is.null`, {
          method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ administrative_dong: dong })
        }).then(() => { filled += 1; }).catch(() => undefined);
      }
    }));
    cursor = rows[Math.max(0, Math.min(next, rows.length) - 1)].id;
    if (next < rows.length) break;
  }
  if (scanned) await supabaseRequest("lead_sync_runs", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify([{
    company_id: companyId, source: "gov", trigger: "cron", started_at: startedAt, finished_at: new Date().toISOString(), status: "success",
    fetched_count: scanned, updated_count: filled, metadata: { kind: "lead_dong", dataset: "lead_dong", cursor, filled, missed }
  }]) }).catch(() => undefined);
  return { companyId, filled, missed, scanned, columnMissing };
}

/**
 * 12/29: 거래처(좌표 있음)·매장(주소만 → 좌표 → 동)에도 행정동. 지역 제휴 광고 묶음·동선용. 비어 있는 행만, 한 번에 최대 200곳씩.
 */
export async function fillCustomerAndStoreDong(deadlineAt: number) {
  if (!process.env.KAKAO_REST_KEY) return { customers: 0, stores: 0, skipped: "no_kakao_key" as const };
  let customers = 0; let stores = 0;
  const customerRows = await supabaseRequest<Array<{ id: string; company_id: string; latitude: number; longitude: number }>>(
    "normalized_customers?select=id,company_id,latitude,longitude&administrative_dong=is.null&latitude=not.is.null&order=id.asc&limit=200"
  ).catch(() => []);
  for (const row of customerRows) {
    if (Date.now() + 5_000 >= deadlineAt) break;
    const dong = await lookupAdministrativeDong(Number(row.latitude), Number(row.longitude));
    if (!dong) continue;
    await supabaseRequest(`normalized_customers?id=eq.${row.id}&company_id=eq.${encodeURIComponent(row.company_id)}&administrative_dong=is.null`, {
      method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ administrative_dong: dong })
    }).then(() => { customers += 1; }).catch(() => undefined);
  }
  const storeRows = await supabaseRequest<Array<{ id: string; base_address: string | null }>>(
    "store_profiles?select=id,base_address&administrative_dong=is.null&base_address=not.is.null&order=id.asc&limit=200"
  ).catch(() => []);
  for (const row of storeRows) {
    if (Date.now() + 5_000 >= deadlineAt) break;
    const point = row.base_address ? await geocodeForBackfill(row.base_address) : null;
    const dong = point ? await lookupAdministrativeDong(point.lat, point.lng) : null;
    if (!dong) continue;
    await supabaseRequest(`store_profiles?id=eq.${row.id}&administrative_dong=is.null`, {
      method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ administrative_dong: dong })
    }).then(() => { stores += 1; }).catch(() => undefined);
  }
  return { customers, stores };
}

/** 영업 지역 첫 채우기가 끝나지 않은 회사들을 예산 안에서 차례로. */
export async function runAreaBackfillForAllCompanies(budgetMs = 40_000) {
  if (!isGovRestaurantApiConfigured() || !isProductionStoreConfigured()) return { configured: false, results: [] };
  const deadlineAt = Date.now() + budgetMs;
  // 12/28: 첫 채우기는 실제 고객사(company_kind=customer)만. 본사(internal)·파일럿은 이미 리드가 쌓여 있거나 대상이 달라 제외.
  const companies = await supabaseRequest<Array<{ id: string }>>("companies?select=id&status=eq.active&company_kind=eq.customer&order=created_at.desc").catch(() => []);
  const results = [];
  for (const company of companies) {
    if (Date.now() + REQUEST_TIMEOUT_MS + 5_000 >= deadlineAt) break;
    results.push(await runCompanyAreaBackfill(company.id, deadlineAt).catch((caught) => ({ companyId: company.id, error: caught instanceof Error ? caught.message.slice(0, 200) : "failed" })));
  }
  // 12/29: 남은 시간은 ① 행정동(좌표만 있으면 빠름) ② 좌표 순서. 모든 활성 회사(파일럿·본사 포함) — 값만 채우고 상태는 안 건드림.
  // 동을 먼저 하는 이유: 좌표 못 찾는 주소가 많은 회사가 시간을 다 써도 동은 계속 찬다. 새로 찾은 좌표의 동은 다음 회차에.
  const activeCompanies = await supabaseRequest<Array<{ id: string }>>("companies?select=id&status=eq.active&order=created_at.desc").catch(() => []);
  const dong = [];
  for (const company of activeCompanies) {
    if (Date.now() + 10_000 >= deadlineAt) break;
    const result = await fillCompanyLeadDong(company.id, deadlineAt).catch(() => ({ companyId: company.id, filled: 0, columnMissing: false }));
    dong.push(result);
    if ("columnMissing" in result && result.columnMissing) break;
  }
  const placeDong = Date.now() + 10_000 < deadlineAt ? await fillCustomerAndStoreDong(deadlineAt).catch(() => ({ customers: 0, stores: 0 })) : { customers: 0, stores: 0 };
  const geocode = [];
  for (const company of activeCompanies) {
    if (Date.now() + 10_000 >= deadlineAt) break;
    geocode.push(await fillCompanyLeadCoordinates(company.id, deadlineAt).catch(() => ({ companyId: company.id, geocoded: 0 })));
  }
  return { configured: true, results, geocode, dong, placeDong };
}
