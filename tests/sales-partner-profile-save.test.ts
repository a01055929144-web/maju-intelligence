import { describe, expect, it } from "vitest";
import { buildCustomerProfilePatch } from "../components/customers/sales-partner-directory";

describe("CX-166 매출처 기존 기본정보 저장", () => {
  it("배송·영업 원장 값과 식별 키는 보존하고 대표 연락처만 바꾼다", () => {
    const source = {
      id: "customer-1",
      address: "기존 주소",
      businessNumber: "1111111111",
      customerName: "기존 상호",
      deliveryManager: "가짜 담당자",
      deliveryVehicle: "가짜 차량",
      email: "old@example.test",
      grade: "A" as const,
      industry: "한식",
      lastOrderDays: 2,
      memoCount: 1,
      monthlyRevenue: 10,
      phone: "010-1111-1111",
      region: "서울",
      taxInvoiceEmail: "old-tax@example.test",
      visitCount: 3
    };

    expect(buildCustomerProfilePatch(source, {
      displayName: "바꾸면 안 되는 상호",
      address: "바꾸면 안 되는 주소",
      businessNumber: "2222222222",
      representativeName: "새 대표자",
      taxInvoiceEmail: "new-tax@example.test",
      contacts: [{ role: "대표", name: "새 담당자", phone: "010-2222-2222", email: "new@example.test", isPrimary: true }]
    })).toMatchObject({
      customerName: "기존 상호",
      address: "기존 주소",
      businessNumber: "1111111111",
      representativeName: "새 대표자",
      phone: "010-2222-2222",
      email: "new@example.test",
      taxInvoiceEmail: "new-tax@example.test",
      deliveryManager: "가짜 담당자",
      deliveryVehicle: "가짜 차량",
      industry: "한식",
      visitCount: 3
    });
  });
});
