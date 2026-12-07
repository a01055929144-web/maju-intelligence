/** R32 FO-5: 새 매출처로 확인한 뒤, 고른 배송 코스를 기존 호차 저장 API로 넣는다. 코스 저장이 실패해도 확인 자체는 끝난 것으로 알린다. */
export async function confirmNewStore(post: (url: string, body: Record<string, unknown>) => Promise<{ customerId?: string }>,
  input: { companyId?: string; storeAccountId: string; vehicle: string }) {
  const done = "새 매출처로 확인했습니다. 접수 대기 주문을 받을 수 있어요.";
  const { customerId } = await post("/api/business-partners/new-stores", { companyId: input.companyId, action: "confirm_customer", storeAccountId: input.storeAccountId });
  if (!input.vehicle) return done;
  try {
    if (!customerId) throw new Error("customerId missing");
    await post("/api/customers/bulk-vehicle", { companyId: input.companyId, customerIds: [customerId], deliveryVehicle: input.vehicle });
    return done;
  } catch {
    return `${done} 다만 배송 코스는 저장하지 못했어요. 거래처 화면에서 다시 지정해 주세요.`;
  }
}
