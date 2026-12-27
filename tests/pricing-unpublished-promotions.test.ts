import { describe, expect, it } from "vitest";
import { countUnpublishedActivePromotions, type DocumentContent, type DocumentVersion, type Promotion } from "../domains/pricing/document";

const line = (promotionId: string | null) => ({
  productId: "10000000-0000-4000-8000-000000000001", displayName: "합성 품목", brand: "", spec: "", unit: "개", price: 1000,
  taxType: "exempt" as const, visible: true, promotionId, startsOn: promotionId ? "2026-12-01" : null,
  endsOn: promotionId ? "2026-12-31" : null, remaining: null, badge: promotionId ? "행사" as const : "",
});
const content = (promotionId: string | null, kind: DocumentContent["kind"] = "sheet"): DocumentContent => ({
  kind, title: "합성 단가표", companyName: "합성 회사", industry: "", contact: "", footer: "", recipient: "",
  validUntil: "2026-12-31", theme: "blue", layout: "auto", showPrice: true, showBrand: true, showSpec: true, lines: [line(promotionId)],
});
const version = (promotionId: string | null): DocumentVersion => ({
  id: "30000000-0000-4000-8000-000000000001", documentId: "20000000-0000-4000-8000-000000000001", version: 1,
  revision: 1, publishedAt: "2026-12-01T00:00:00Z", content: content(promotionId), unavailablePromotions: [], promotionStock: {},
});
const promotion = (patch: Partial<Promotion> = {}): Promotion => ({
  id: "40000000-0000-4000-8000-000000000001", productId: "10000000-0000-4000-8000-000000000001", name: "합성 행사",
  displayName: "합성 행사", startsOn: "2026-12-01", endsOn: "2026-12-31", price: 900, stock: null, perStoreLimit: null,
  allowSheet: true, badge: "행사", revision: 1, taxType: "exempt", ...patch,
});

describe("unpublished active promotion notice", () => {
  it("counts an active draft promotion missing from the latest published sheet", () => {
    expect(countUnpublishedActivePromotions(content(promotion().id), version(null), [promotion()], "2026-12-27")).toBe(1);
  });

  it("does not count published, inactive, unavailable, or quote promotions", () => {
    expect(countUnpublishedActivePromotions(content(promotion().id), version(promotion().id), [promotion()], "2026-12-27")).toBe(0);
    expect(countUnpublishedActivePromotions(content(promotion().id), version(null), [promotion({ endsOn: "2026-12-26" })], "2026-12-27")).toBe(0);
    expect(countUnpublishedActivePromotions(content(promotion().id), version(null), [promotion({ stock: 0 })], "2026-12-27")).toBe(0);
    expect(countUnpublishedActivePromotions(content(promotion().id, "quote"), version(null), [promotion()], "2026-12-27")).toBe(0);
  });
});
