import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SalesPartnerProfileLinks } from "../components/customers/sales-partner-directory";

it("CX-166 기본정보에서 기존 영업 기록과 지도 경로를 유지한다", () => {
  const html = renderToStaticMarkup(<SalesPartnerProfileLinks customerId="customer-1" query={(path, customerId) => customerId ? `${path}&customerId=${customerId}` : path} />);
  expect(html).toContain("영업 기록 열기");
  expect(html).toContain("/crm/timeline?section=history&amp;customerId=customer-1");
  expect(html).toContain("지도에서 보기");
  expect(html).toContain('href="/map"');
});
