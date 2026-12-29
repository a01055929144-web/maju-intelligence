import { supabaseRequest } from "@/lib/store/00-core";

/**
 * 12/15 대표 신고(홍곱창 신촌점): 거래처 정보에서 주소를 고쳐도 다시 예전 주소로 보였다.
 * 원인: 화면·지도·매장 주문은 배송 기본 주소(delivery_base_address, 매장이 넣은 주소)가 있으면 그것을 먼저 보여 주는데,
 * 고객사가 거래처 주소를 고치면 address 만 바뀌고 배송 기본 주소는 예전 값 그대로였다.
 * 고객사가 주소를 바꿔 저장하면, 배송 기본 주소가 이미 있는 거래처는 그 값도 같은 주소로 맞춘다(상세 주소는 그대로).
 * 배송 기본 주소가 없는 거래처·칸이 없는 환경·실패는 조용히 넘어간다(거래처 저장 자체는 이미 끝났다).
 */
export async function syncDeliveryBaseAddress(companyId: string, customerId: string, address: string | undefined) {
  const base = (address ?? "").trim();
  if (!companyId || !customerId || !base || customerId.startsWith("local-")) return "skipped" as const;
  try {
    const rows = await supabaseRequest<Array<{ id: string }>>(
      `normalized_customers?company_id=eq.${encodeURIComponent(companyId)}&id=eq.${encodeURIComponent(customerId)}` +
      `&delivery_base_address=not.is.null&delivery_base_address=neq.${encodeURIComponent(base)}&select=id`,
      { method: "PATCH", body: JSON.stringify({ delivery_base_address: base }) },
    );
    return rows.length ? "synced" as const : "unchanged" as const;
  } catch {
    return "failed" as const;
  }
}
