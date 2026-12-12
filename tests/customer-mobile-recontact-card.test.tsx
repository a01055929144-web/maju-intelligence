import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CustomerMobileRecontactCard } from "@/app/dashboard/customer-mobile-recontact-card";

describe("customer mobile recontact card", () => {
  it("shows only the due count without customer details", () => {
    const html = renderToStaticMarkup(<CustomerMobileRecontactCard count={2} />);
    expect(html).toContain("재컨택");
    expect(html).toContain("2건");
    expect(html).toContain("/revenue/contacts?due=action");
    expect(html).not.toContain("합성 오늘 매장");
    expect(html).not.toContain("010-");
  });

  it("stays hidden without due schedules", () => {
    expect(renderToStaticMarkup(<CustomerMobileRecontactCard count={0} />)).toBe("");
  });
});
