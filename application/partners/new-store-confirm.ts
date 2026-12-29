/** R32 FO-5: 새 매출처로 확인한 뒤, 고른 배송 코스·결제 조건을 저장한다. 그 저장이 실패해도 확인 자체는 끝난 것으로 알린다. */
export async function confirmNewStore(post: (url: string, body: Record<string, unknown>) => Promise<{ customerId?: string }>,
  input: { companyId?: string; storeAccountId: string; vehicle: string; paymentTermId?: string }) {
  const done = "새 매출처로 확인했습니다. 접수 대기 주문을 받을 수 있어요.";
  const { customerId } = await post("/api/business-partners/new-stores", { companyId: input.companyId, action: "confirm_customer", storeAccountId: input.storeAccountId });
  const failed: string[] = [];
  const save = async (failure: string, url: string, body: Record<string, unknown>) => {
    try {
      if (!customerId) throw new Error("customerId missing");
      await post(url, body);
    } catch { failed.push(failure); }
  };
  if (input.vehicle) await save("배송 코스는 저장하지 못했어요. 거래처 화면에서 다시 지정해 주세요.", "/api/customers/bulk-vehicle", { companyId: input.companyId, customerIds: [customerId], deliveryVehicle: input.vehicle });
  if (input.paymentTermId) await save("결제 조건은 저장하지 못했어요.", "/api/payment-terms", { companyId: input.companyId, action: "assign", customerId, id: input.paymentTermId });
  return failed.length ? `${done} 다만 ${failed.join(" ")}` : done;
}
