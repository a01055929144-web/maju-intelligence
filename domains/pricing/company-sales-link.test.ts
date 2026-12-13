import { describe, expect, it } from "vitest";
import { documentShareLinkId } from "./document-share";
import { companySalesLinkCode, companySalesLinkId } from "./company-sales-link";

const company = "a1b2c3d4-1111-4222-8333-444455556666";

describe("company sales link code", () => {
  it("round-trips and is not mistaken for a document share code", () => {
    const code = companySalesLinkCode(company);
    expect(companySalesLinkId(code)).toBe(company);
    expect(documentShareLinkId(code)).toBeNull();
  });
  it("rejects anything else", () => {
    for (const bad of ["", "co-", company, `co-${"z".repeat(32)}`, `${companySalesLinkCode(company)}x`, "Ab3dEf7hJk"]) expect(companySalesLinkId(bad)).toBeNull();
  });
});
