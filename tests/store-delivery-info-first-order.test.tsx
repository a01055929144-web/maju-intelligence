import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StoreDeliveryInfoSheet } from "../components/store-delivery-info-sheet";

describe("first order delivery information", () => {
  it("shows the address-to-save steps before the required fields", () => {
    const html = renderToStaticMarkup(<StoreDeliveryInfoSheet companyId="company-a" storeAccountId="store-a" onClose={() => undefined} onSaved={() => undefined} />);
    expect(html).toContain("배송 정보 입력 순서");
    expect(html).toContain("주소를 검색하고 검색 결과에서 배송 주소를 선택합니다.");
    expect(html).toContain("빠진 항목을 입력합니다.");
    expect(html).toContain("배송 정보 저장");
    expect(html).toContain("주문 확인으로 돌아갑니다.");
  });
});
