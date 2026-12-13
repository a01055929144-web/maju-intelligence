import { kstDateKey, kstToday } from "../../domains/shared/kst-date";
import { isFeatureEnabled } from "../../lib/feature-flags";
import { supabaseRequest } from "../../lib/store";

// S1: 오늘(한국 시간) 매입가를 올리지 않았으면 홈에 알린다. 아침 업로드 전에는 알리지 않는다.
const ALERT_FROM_HOUR = 10;

export async function isPurchaseUploadMissing(companyId: string, now: Date = new Date()): Promise<boolean> {
  if (!isFeatureEnabled("PURCHASE_UPLOAD_ALERT", companyId)) return false;
  const today = kstToday(now);
  if (!today || kstDateKey(now.getTime() - ALERT_FROM_HOUR * 3_600_000) !== today) return false;
  const since = `company_id=eq.${encodeURIComponent(companyId)}&created_at=gte.${encodeURIComponent(`${today}T00:00:00+09:00`)}&limit=1`;
  try {
    const found = await Promise.all([
      supabaseRequest<unknown[]>(`purchase_receipt_lines?select=id&source=eq.upload&${since}`),
      supabaseRequest<unknown[]>(`purchase_cost_date_batches_v2?select=id&status=neq.restored&${since}`),
      supabaseRequest<unknown[]>(`purchase_cost_batches?select=id&restored_at=is.null&${since}`)
    ]);
    return found.every(rows => rows.length === 0);
  } catch (error) {
    // 올렸는지 알 수 없으면 "안 올렸다"고 말하지 않는다.
    console.error("purchase upload alert check failed", error);
    return false;
  }
}
