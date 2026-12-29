import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MobileRouteActionPanel, resolvePhoneActionText } from "../components/mobile-route-action-panel";

it("기사 길 안내는 CC-54 카카오내비 동작을 누르는 버튼으로 노출한다", () => {
  const html = renderToStaticMarkup(
    <MobileRouteActionPanel
      address="서울 중구 배송로 1"
      customerId="customer-1"
      customerName="가짜식당"
      point={{ lat: 37.5, lng: 127.1 }}
    />
  );
  expect(html).toContain("카카오내비 길 안내");
  expect(html).toContain('type="button"');
  expect(html).not.toContain("map.kakao.com/link/search");
});

it("임시 직원만 연락처 번호 대신 전화 버튼 문구를 사용한다", () => {
  expect(resolvePhoneActionText("010-1234-0001", "연락처 확인 중", true)).toEqual({ ariaLabel: "거래처에 전화", text: "전화" });
  const source = readFileSync("components/mobile-route-action-panel.tsx", "utf8");
  expect(source).toContain("window.location.href = `tel:${phone.replace");
});

it("정규 기사는 기존 연락처 번호 표시를 유지한다", () => {
  expect(resolvePhoneActionText("010-1234-0001", "연락처 확인 중", false)).toEqual({ ariaLabel: "010-1234-0001", text: "010-1234-0001" });
  const source = readFileSync("components/mobile-route-action-panel.tsx", "utf8");
  expect(source).toContain("if (!phone || !stopId) return");
});

it("12/26 기사: quickComplete면 카드에는 [도착]·[배송 완료]·[사진 찍고 완료]가 없다 — 완료는 아래 큰 버튼 하나 (MOBILE_SHELL_V2)", () => {
  const quick = renderToStaticMarkup(<MobileRouteActionPanel address="합성로 1" customerId="c" customerName="합성 매장" quickComplete receiptWorkflowEnabled stopId="s" />);
  expect(quick).not.toContain("사진 찍고 완료");
  expect(quick).not.toContain(">도착<");
  expect(quick).toContain("못 함");
  expect(quick).toContain('href="#delivery-proof"');
  expect(quick).toContain("적치 촬영");
  expect(quick).toContain('href="#delivery-problem"');
  expect(quick).toContain('href="#loading-position"');
  const legacy = renderToStaticMarkup(<MobileRouteActionPanel address="합성로 1" customerId="c" customerName="합성 매장" receiptWorkflowEnabled stopId="s" />);
  expect(legacy).not.toContain("적치 촬영");
  expect(legacy).toContain("배송 완료");
  expect(legacy).not.toContain("사진 찍고 완료");
});
