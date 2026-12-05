import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { StoreOrderDock } from "../components/store-order-dock";

it("keeps the mobile order dock flush above the bottom navigation", () => {
  const html = renderToStaticMarkup(
    <StoreOrderDock className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))]" count={2} onCart={() => undefined} onOrder={() => undefined} orderDisabled={false} total={12000} />,
  );

  expect(html).toContain("bottom-[calc(4.5rem+env(safe-area-inset-bottom))]");
  expect(html).toContain("pb-3");
  expect(html).not.toContain("pb-[calc(0.75rem+env(safe-area-inset-bottom))]");
});
