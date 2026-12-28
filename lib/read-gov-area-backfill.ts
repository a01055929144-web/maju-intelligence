"use server";

import { headers } from "next/headers";
import { NextRequest } from "next/server";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { BACKFILL_DATASETS, type BackfillCursor } from "@/lib/gov-area-backfill";
import { isProductionStoreConfigured, supabaseRequest } from "@/lib/store";

type AreaRun = {
  company_id: string;
  finished_at: string | null;
  metadata: {
    codes: string[];
    cursors: Record<string, BackfillCursor>;
    progress: { done: number; total: number; pages: number; totalPages: number; rows: number };
  };
};

export async function readGovAreaBackfill() {
  // 기존 GET과 같은 세션·사이트 판정. 외부에서 회사 인수를 받지 않는다.
  const site = (await headers()).get("x-maju-site");
  const request = new NextRequest("https://local.invalid/leads", { headers: site ? { "x-maju-site": site } : {} });
  const scope = await getRequestAuthScope(request);
  if (!scope.ok || !scope.companyId || !scopeHasCapability(scope, "manage_sales")) return;
  if (!isProductionStoreConfigured()) return;
  const [run] = await supabaseRequest<AreaRun[]>(
    `lead_sync_runs?select=company_id,finished_at,metadata&company_id=eq.${encodeURIComponent(scope.companyId)}&source=eq.gov&metadata->>kind=eq.area_backfill&order=started_at.desc&limit=1`
  );
  if (!run) return null;
  if (run.company_id !== scope.companyId) return;
  const { codes, cursors, progress } = run.metadata;
  const areas = Array.from(new Set(codes));
  if (!areas.length) return null;
  let done = 0;
  let delayed = 0;
  let knownTotal = progress.total === areas.length * BACKFILL_DATASETS.length;
  for (const code of areas) {
    const pair = BACKFILL_DATASETS.map(dataset => cursors[`${dataset}:${code}`]);
    if (pair.some(cursor => cursor?.totalPages == null)) knownTotal = false;
    if (pair.some(cursor => cursor?.timeouts >= 3)) delayed++;
    else if (pair.every(cursor => cursor?.done === true && cursor.timeouts === 0)) done++;
  }
  return {
    done, total: areas.length, delayed, rows: progress.rows, pages: progress.pages,
    totalPages: knownTotal && progress.totalPages > 0 ? progress.totalPages : null, lastRunAt: run.finished_at
  };
}
