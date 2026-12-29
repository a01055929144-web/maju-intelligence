import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/store",
  useSearchParams: () => new URLSearchParams("view=order"),
}));
vi.mock("@/components/app-sidebar", () => ({ AppSidebar: () => <aside>PC 메뉴</aside> }));

import { StoreAppShell } from "../components/store-app-shell";

it("uses the shared mobile shell only while MOBILE_SHELL_V2 is enabled", () => {
  const render = (mobileShellV2: boolean) => renderToStaticMarkup(
    <StoreAppShell mobile={{ storeName: "합성 매장" }} mobileShellV2={mobileShellV2}><p>매장 본문</p></StoreAppShell>,
  );
  const enabled = render(true);
  expect(enabled).toContain("text-[15px]");
  expect(enabled).toContain('aria-label="매장 메뉴"');
  expect(enabled).toContain("safe-area-inset-bottom");
  expect(enabled).toContain("max-sm:[&amp;&gt;main&gt;header]:hidden");
  expect(enabled).toContain("max-sm:[&amp;&gt;main&gt;nav]:hidden");
  expect(enabled.match(/매장 본문/g)).toHaveLength(1);
  expect(render(false)).not.toContain("text-[15px]");
});

it("shows the four store mobile destinations including order history", () => {
  const html = renderToStaticMarkup(
    <StoreAppShell mobile={{ storeName: "합성 매장" }} mobileShellV2><p>매장 본문</p></StoreAppShell>,
  );

  expect(html).toContain(">홈<");
  expect(html).toContain(">주문<");
  expect(html).toContain(">주문 내역<");
  expect(html).toContain(">내 매장<");
  expect(html).not.toContain(">데이터<");
  expect(html).toContain("/store?view=history");
});
