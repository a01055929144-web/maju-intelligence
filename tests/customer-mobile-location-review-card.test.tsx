import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CustomerMobileLocationReviewCard } from "@/app/dashboard/customer-mobile-location-review-card";

describe("customer mobile location review card", () => {
  it("links a synthetic location review to the matching course stop", () => {
    const html = renderToStaticMarkup(<CustomerMobileLocationReviewCard items={[
      { id: "event-1", customerId: "customer-1", customerName: "합성 위치 확인 매장" },
    ]} />);
    expect(html).toContain("위치 확인 필요");
    expect(html).toContain("합성 위치 확인 매장");
    expect(html).toContain("customer=customer-1");
  });

  it("stays hidden without location review events", () => {
    expect(renderToStaticMarkup(<CustomerMobileLocationReviewCard items={[]} />)).toBe("");
  });
});
