import "server-only";
import { supabaseRequest } from "../store";
import { getStoreDeliveryEligibility, storeAddressVerificationEnabled } from "./store-delivery-eligibility";
import { readCustomerDeliveryInfo } from "./store-delivery-info-read";
import type { MissingDeliveryInfo } from "../../domains/order/delivery-info";
import { deliveryBlockGuide, deliveryEligibilityMessage } from "../../domains/order/delivery-eligibility";

const q = encodeURIComponent;
/** deliveryInfo.passwordSet은 있음/없음만(값은 절대 싣지 않는다). passwordSet=null이면 이 회사는 비밀번호를 받지 않는다. */
export type StoreOrderStatus = { orderable: boolean; reason: string; headline: string; message: string; deliveryInfo: {
  addressEditHref: string | null; missing: MissingDeliveryInfo[]; passwordSet: boolean | null;
} };

/**
 * CX-145 P1-3: 고객사 화면(거래처 상세)에 "이 매장은 왜 주문이 안 되는지"를 보여 주는 읽기 전용 사유.
 * 매장 주문 화면과 같은 규칙: 주소 확인이 켜진 회사는 getStoreDeliveryEligibility, 아니면 거래처 → 권역 → 회사 기본 배송 요일.
 */
export async function readStoreOrderStatus(companyId: string, customerId: string): Promise<StoreOrderStatus> {
  let reason = "eligible";
  const verificationEnabled = storeAddressVerificationEnabled(companyId);
  if (verificationEnabled) {
    const eligibility = await getStoreDeliveryEligibility(companyId, customerId);
    if (!eligibility.eligible) reason = eligibility.reason;
  } else {
    const [customers, rules, profiles] = await Promise.all([
      supabaseRequest<Array<{ delivery_territory_id: string | null }>>(`normalized_customers?select=delivery_territory_id&company_id=eq.${q(companyId)}&id=eq.${q(customerId)}&limit=1`),
      supabaseRequest<Array<{ delivery_weekdays: number[] | null }>>(`store_order_customer_rules?select=delivery_weekdays&company_id=eq.${q(companyId)}&customer_id=eq.${q(customerId)}&limit=1`),
      supabaseRequest<Array<{ delivery_weekdays: number[] | null }>>(`company_profiles?select=delivery_weekdays&company_id=eq.${q(companyId)}&limit=1`).catch(() => []),
    ]);
    const territory = customers[0]?.delivery_territory_id
      ? await supabaseRequest<Array<{ delivery_weekdays: number[] | null }>>(`store_order_territory_rules?select=delivery_weekdays&company_id=eq.${q(companyId)}&territory_id=eq.${q(customers[0].delivery_territory_id)}&limit=1`)
      : [];
    const weekdays = rules[0]?.delivery_weekdays ?? territory[0]?.delivery_weekdays ?? profiles[0]?.delivery_weekdays ?? [];
    if (!weekdays.length) reason = "weekdays_unconfigured";
  }
  const info = await readCustomerDeliveryInfo(companyId, customerId).catch(() => null);
  const deliveryInfo = {
    addressEditHref: info?.storeAccountId
      ? `/store?companyId=${q(companyId)}&storeAccountId=${q(info.storeAccountId)}#store-address-management`
      : null,
    missing: info?.missing ?? [], passwordSet: info?.hasProfile && info.required.receiveMethod ? info.hasAccessPassword : null,
  };
  // 12/31 대표 "주소가 있는데 왜 '배송지 주소가 없습니다'?": 매장 앱에 아직 연결되지 않은 거래처는 매장 쪽 배송지(기본·상세 주소)가
  // 있을 수 없다. 주소 문제처럼 보이지 않게 '매장 연결 전'으로 따로 알린다(배송지는 연결 뒤 점주가 확인).
  if (info && !info.storeAccountId) {
    return { orderable: false, reason: "store_not_connected", headline: "매장 앱 연결 전",
      message: "이 거래처는 아직 매장 앱에 연결되지 않았습니다. 영업 링크(QR)로 점주가 카카오 가입하면 연결되고, 그때 배송지를 한 번 확인하면 주문할 수 있습니다. 위 거래처 주소는 그대로 둡니다.",
      deliveryInfo: { ...deliveryInfo, missing: [] } };
  }
  if (reason === "eligible" && verificationEnabled && deliveryInfo.missing.length) {
    return { orderable: false, reason: "delivery_info_missing", headline: "배송 정보 입력이 필요합니다",
      message: "매장에서 빠진 배송 정보를 입력한 뒤 주문해 주세요.", deliveryInfo };
  }
  if (reason === "eligible") return { orderable: true, reason, headline: "주문할 수 있습니다", message: "", deliveryInfo };
  return { orderable: false, reason, headline: deliveryBlockGuide(reason).headline, message: deliveryEligibilityMessage(reason), deliveryInfo };
}
