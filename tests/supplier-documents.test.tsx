import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SupplierDocuments } from "@/components/product-supplier-workspace";

describe("CX-166 매입처 기존 문서", () => {
  it("등록된 사업자등록증을 새 탭에서 연다", () => {
    const html = renderToStaticMarkup(<SupplierDocuments businessLicenseFileUrl="https://files.example.test/license.pdf" />);
    expect(html).toContain("사업자등록증 열기");
    expect(html).toContain('href="https://files.example.test/license.pdf"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noreferrer"');
  });

  it("등록된 문서가 없으면 빈 영역을 만들지 않는다", () => {
    expect(renderToStaticMarkup(<SupplierDocuments />)).toBe("");
  });
});
