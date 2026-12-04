import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OrderFulfillmentWorkspace } from "../components/order-fulfillment-workspace";

describe("fulfillment read-only action", () => {
  it("disables dispatch while keeping the read-only guidance", () => {
    const html = renderToStaticMarkup(<OrderFulfillmentWorkspace canDispatch={false} companyId="00000000-0000-4000-8000-000000000001" />);
    expect(html).toContain("현재 계정은 자료 확인과 인쇄만 할 수 있습니다.");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>출고 확정<\/button>/);
  });

  it("keeps dispatch available to an authorized account once orders load", () => {
    const html = renderToStaticMarkup(<OrderFulfillmentWorkspace companyId="00000000-0000-4000-8000-000000000001" />);
    expect(html).not.toContain("현재 계정은 자료 확인과 인쇄만 할 수 있습니다.");
  });
});
