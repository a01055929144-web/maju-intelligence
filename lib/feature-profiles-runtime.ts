import { supabaseRequest } from "@/lib/store/00-core";
import { expandFeatureProfiles, type FeatureProfileSnapshot, type FeatureSwitchGroup } from "@/lib/feature-profiles";

/**
 * 관리자 화면에서 정한 기능 묶음(company_feature_profiles)을 서버 환경값 스위치로 펼친다.
 * 처음 본 환경값을 기준선으로 두고 매번 기준선에서 다시 계산하므로, 묶음을 끄면 그 회사 ID도 빠진다.
 * 표가 아직 없거나(승인 전) 읽기에 실패하면 기준선 그대로 둔다.
 */
// 1/1: Next.js는 instrumentation과 각 route를 따로 묶어 이 모듈이 여러 벌 생긴다. 모듈 변수에 두면
// route 쪽 사본은 기준선이 비어 '펼친 값'을 기준선으로 착각한다(정기 발송 503 재발 원인). 기준선은 env 객체별로 전역에 둔다.
type Baseline = Record<string, string | undefined>;
const store = globalThis as { __majuFeatureBaselines?: WeakMap<object, Baseline> };
const baselines = store.__majuFeatureBaselines ??= new WeakMap<object, Baseline>();
let lastSnapshot: FeatureProfileSnapshot = {};

type Row = { company_id: string; groups: FeatureSwitchGroup[] | null; is_reference: boolean };

export async function readFeatureProfileSnapshot(): Promise<FeatureProfileSnapshot> {
  const rows = await supabaseRequest<Row[]>("company_feature_profiles?select=company_id,groups,is_reference");
  return {
    reference: rows.find((row) => row.is_reference)?.company_id || null,
    groups: Object.fromEntries(rows.filter((row) => !row.is_reference).map((row) => [row.company_id, row.groups || []]))
  };
}

export function applyFeatureProfileSnapshot(snapshot: FeatureProfileSnapshot, env: NodeJS.ProcessEnv = process.env) {
  let baseline = baselines.get(env);
  if (!baseline) { baseline = Object.fromEntries(Object.entries(env).filter(([key]) => key.endsWith("_COMPANY_IDS"))); baselines.set(env, baseline); }
  const changes = expandFeatureProfiles({ ...env, ...baseline }, snapshot);
  for (const [key, value] of Object.entries(baseline)) env[key] = changes[key] ?? value;
  for (const [key, value] of Object.entries(changes)) if (!(key in baseline)) env[key] = value;
  lastSnapshot = snapshot;
  return Object.keys(changes).length;
}

/** 기능 묶음으로 펼치기 전, 운영 환경에 직접 넣은 값. 승인 범위가 '대표 회사만'인 작업(정기 발송 등)이 묶음 상속으로 넓어지지 않게 쓴다. */
export function baselineCompanyIds(key: string, env: NodeJS.ProcessEnv = process.env) {
  const baseline = baselines.get(env);
  return (baseline && key in baseline ? baseline[key] : env[key]) ?? "";
}

export async function refreshFeatureProfiles() {
  if (process.env.FEATURE_PROFILES_DB === "off") return 0; // 읽기 전용 시험 서버 등
  lastRefreshAt = Date.now();
  try {
    return applyFeatureProfileSnapshot(await readFeatureProfileSnapshot());
  } catch {
    return applyFeatureProfileSnapshot(lastSnapshot);
  }
}

export function currentFeatureProfileSnapshot() { return lastSnapshot; }

// 12/28: 서버리스 인스턴스는 요청 사이에 멈춰 1분 타이머가 돌지 않는다 → 인스턴스마다 메뉴가 다르게 나옴.
// 기능 확인(isFeatureEnabled)이 불릴 때 60초가 지났으면 뒤에서 다시 읽는다(그 요청은 기존 값, 다음 요청부터 새 값).
let lastRefreshAt = 0;
let refreshing: Promise<number> | null = null;
export function refreshFeatureProfilesIfStale(maxAgeMs = 60_000) {
  if (refreshing || Date.now() - lastRefreshAt < maxAgeMs) return;
  lastRefreshAt = Date.now();
  refreshing = refreshFeatureProfiles().finally(() => { refreshing = null; });
}
(globalThis as { __majuFeatureProfileTick?: () => void }).__majuFeatureProfileTick = () => refreshFeatureProfilesIfStale();
