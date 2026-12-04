import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SalesPartnerDocuments, SalesPartnerProfileLinks } from "../components/customers/sales-partner-directory";

it("CX-166 기본정보에서 기존 영업 기록과 지도 경로를 유지한다", () => {
  const html = renderToStaticMarkup(<SalesPartnerProfileLinks customerId="customer-1" query={(path, customerId) => customerId ? `${path}&customerId=${customerId}` : path} />);
  expect(html).toContain("영업 기록 열기");
  expect(html).toContain("/crm/timeline?section=history&amp;customerId=customer-1");
  expect(html).toContain("지도에서 보기");
  expect(html).toContain('href="/map"');
});

it("CX-166 기본정보에서 기존 사업자등록증과 통장사본을 연다", () => {
  const html = renderToStaticMarkup(<SalesPartnerDocuments bankAccountFileUrl="https://files.example.test/bank.pdf" businessLicenseFileUrl="https://files.example.test/license.pdf" />);
  expect(html).toContain("사업자등록증 열기");
  expect(html).toContain('href="https://files.example.test/license.pdf"');
  expect(html).toContain("통장사본 열기");
  expect(html).toContain('href="https://files.example.test/bank.pdf"');
  expect(html.match(/target="_blank"/g)).toHaveLength(2);
  expect(html.match(/rel="noreferrer"/g)).toHaveLength(2);
});

it("CX-166 기본정보에 기존 첨부 서류가 없으면 빈 영역을 만들지 않는다", () => {
  expect(renderToStaticMarkup(<SalesPartnerDocuments />)).toBe("");
});
