import { describe, expect, it } from "vitest";
import { normalizeProductSupplierProfile } from "../domains/purchasing/supplier-profile";

describe("normalizeProductSupplierProfile", () => {
  it("normalizes a formatted business number and empty values", () => {
    expect(normalizeProductSupplierProfile({
      address: "  합성로 1  ",
      addressDetail: "  2층  ",
      businessNumber: "123-45-67890",
      contactName: "  홍길동  ",
      displayName: "  합성 매입처  ",
      isActive: false,
      memo: "   ",
      taxInvoiceEmail: " tax@example.test "
    })).toEqual(expect.objectContaining({
      address: "합성로 1",
      address_detail: "2층",
      business_number: "1234567890",
      contact_name: "홍길동",
      name: "합성 매입처",
      is_active: false,
      memo: null,
      tax_invoice_email: "tax@example.test"
    }));
  });

  it("rejects a business number that is not ten digits", () => {
    expect(() => normalizeProductSupplierProfile({ businessNumber: "123-45-678" }))
      .toThrow("숫자 10자리");
  });

  it("enforces database-compatible field lengths", () => {
    expect(() => normalizeProductSupplierProfile({ contactPhone: "1".repeat(31) }))
      .toThrow("30자 이하");
  });

  it("enforces the existing tax invoice email column length", () => {
    expect(() => normalizeProductSupplierProfile({ taxInvoiceEmail: "a".repeat(255) }))
      .toThrow("계산서 이메일은 254자 이하");
  });

  it("enforces the existing address field lengths", () => {
    expect(() => normalizeProductSupplierProfile({ addressDetail: "가".repeat(201) }))
      .toThrow("상세주소 값은 200자 이하");
  });

  it("rejects an empty supplier display name when it is being changed", () => {
    expect(() => normalizeProductSupplierProfile({ displayName: "   " }))
      .toThrow("상호는 1~200자");
  });

  it("does not change the status when the existing caller omits it", () => {
    expect(normalizeProductSupplierProfile({}).is_active).toBeUndefined();
  });
});

it("매입 파일 별칭을 정리하고 생략과 전체 해제를 구분한다", () => {
  const profile = { displayName: "합성매입처", businessNumber: "123-45-67890", paymentTerms: "익월 10일" };
  expect(normalizeProductSupplierProfile(profile)).not.toHaveProperty("aliases");
  expect(normalizeProductSupplierProfile({ ...profile, aliases: [] }).aliases).toEqual([]);
  expect(normalizeProductSupplierProfile({ ...profile, aliases: [" 합성A ", "합성A", "합성B"] })).toMatchObject({
    aliases: ["합성A", "합성B"], business_number: "1234567890", payment_terms: "익월 10일",
  });
  expect(() => normalizeProductSupplierProfile({ ...profile, aliases: ["가\n나"] })).toThrow(/별칭/);
  expect(() => normalizeProductSupplierProfile({ ...profile, aliases: Array(31).fill("가") })).toThrow(/별칭/);
});
