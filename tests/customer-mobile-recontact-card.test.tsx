import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CustomerMobileRecontactCard } from "@/app/dashboard/customer-mobile-recontact-card";

describe("customer mobile recontact card", () => {
  it("shows due schedules without phone or memo data", () => {
    const html = renderToStaticMarkup(<CustomerMobileRecontactCard items={[
      { id: "a1", businessName: "합성 오늘 매장", overdue: false },
      { id: "a2", businessName: "합성 지난 매장", overdue: true },
    ]} />);
    expect(html).toContain("재컨택");
    expect(html).toContain("합성 오늘 매장");
    expect(html).toContain("기한 지남");
    expect(html).toContain("/revenue/contacts?due=action");
    expect(html).not.toContain("010-");
  });

  it("stays hidden without due schedules", () => {
    expect(renderToStaticMarkup(<CustomerMobileRecontactCard items={[]} />)).toBe("");
  });
});
