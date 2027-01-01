import { hasFeatureRollout } from "./feature-flags";
import { supabaseRequest } from "./store";

type Activation = {
  id: string;
  store_name: string | null;
  prepared_at: string;
  consumed_at: string | null;
  cancelled_at: string | null;
  expires_at: string;
};

// Public signup links only. Link use does not establish an approval decision.
export function signupHistory(row: Activation, now: number) {
  const expired = Date.parse(row.expires_at) <= now;
  const event = row.cancelled_at || row.consumed_at || (expired ? row.expires_at : null);
  return {
    id: row.id,
    store: row.store_name || "매장명 미입력",
    prepared: row.prepared_at,
    status: row.cancelled_at ? "취소" : row.consumed_at ? "사용 완료" : expired ? "만료" : "미사용",
    event,
  };
}

export async function getAdminOwnerRequests() {
  if (!hasFeatureRollout("ADMIN_STORE_MANAGEMENT")) return { status: "off" } as const;
  try {
    if (process.env.CI_ADMIN_STORE_FIXTURES === "enabled" && process.env.VERCEL_ENV !== "production") {
      const rows: OwnerSignupRow[] = [];
      return { status: "ready", pendingCount: null, rows } as const;
    }
    const rows = await supabaseRequest<Activation[]>(
      "store_owner_activation_requests?public_idempotency_key=not.is.null&select=id,store_name,prepared_at,consumed_at,cancelled_at,expires_at&order=prepared_at.desc,id.desc&limit=50"
    );
    const now = Date.now();
    return { status: "ready", pendingCount: null, rows: rows.map(row => signupHistory(row, now)) } as const;
  } catch {
    return { status: "error" } as const;
  }
}
export type OwnerSignupRow = ReturnType<typeof signupHistory>;

