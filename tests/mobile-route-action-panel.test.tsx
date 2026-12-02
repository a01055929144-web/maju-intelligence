import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MobileRouteActionPanel } from "../components/mobile-route-action-panel";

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

it("임시 직원 화면은 연락처 번호 대신 전화 버튼 문구만 렌더링한다", () => {
  const source = readFileSync("components/mobile-route-action-panel.tsx", "utf8");
  expect(source).toContain('{phone ? "전화" : phoneLabel}');
  expect(source).not.toContain("{phone || phoneLabel}");
  expect(source).toContain('aria-label={phone ? "거래처에 전화" : phoneLabel}');
});
