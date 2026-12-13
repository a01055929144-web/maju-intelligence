import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PricingDocumentOrderQr } from "@/components/pricing-document-order-qr";
import type { DocumentVersion } from "@/domains/pricing/document";

const version = { id: "v", documentId: "d", version: 3, content: { validUntil: "2026-12-31" } } as unknown as DocumentVersion;

describe("견적서·단가표 영업 QR", () => {
  it("회사 영업 링크가 있으면 '영업 QR 넣기' 하나를 앞에 두고, 문서별 링크는 다른 방법으로 접는다", () => {
    const html = renderToStaticMarkup(<PricingDocumentOrderQr companyId="c" initiallyOpen onInsert={() => undefined} publicSharingAvailable salesLinkUrl="https://example.test/s/co-abc" version={version} />);
    expect(html).toContain("영업 QR 넣기");
    expect(html).toContain("영업 링크 복사");
    expect(html).toMatch(/<details[^>]*>.*다른 방법.*주문 링크 QR 만들기.*<\/details>/s);
    expect(html.indexOf("영업 QR 넣기")).toBeLessThan(html.indexOf("다른 방법"));
  });

  it("영업 링크가 없으면 기존 흐름 그대로", () => {
    const html = renderToStaticMarkup(<PricingDocumentOrderQr companyId="c" onInsert={() => undefined} publicSharingAvailable version={version} />);
    expect(html).toContain("주문 링크 QR 만들기");
    expect(html).not.toContain("영업 QR 넣기");
  });
});
