import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PAYMENT_CYCLE_OPTIONS, companyProfileProgress, formatSettlementAccount, redactCompanyProfile, sanitizeCompanyProfilePatch, visibleCompanyProfileSections } from "../domains/organization/company-profile";

describe("company profile (11/3)", () => {
  it("ignores locked and admin-only fields for operator accounts", () => {
    const { patch } = sanitizeCompanyProfilePatch({ owner_name: "x", settlement_account_number: "1", admin_memo: "m", main_phone: "010-1111-2222" }, false);
    expect(patch).toEqual({ main_phone: "010-1111-2222" });
  });
  it("lets admins edit locked and admin fields", () => {
    const { patch } = sanitizeCompanyProfilePatch({ owner_name: "대표", grade: "A" }, true);
    expect(patch).toEqual({ owner_name: "대표", grade: "A" });
  });
  it("keeps only known options and weekdays, validates mobile phone", () => {
    const { patch } = sanitizeCompanyProfilePatch({
      delivery_methods: ["직배송", "드론"],
      delivery_weekdays: [1, 1, 9, 6],
      payment_cycle: "월말"
    }, false);
    expect(patch.delivery_methods).toEqual(["직배송"]);
    expect(sanitizeCompanyProfilePatch({ main_phone: "02-123-4567" }, false).error).toBeTruthy();
    expect(sanitizeCompanyProfilePatch({ main_phone: "010-1234-5678" }, false).patch.main_phone).toBe("010-1234-5678");
    expect(patch.delivery_weekdays).toEqual([1, 6]);
    expect(patch.payment_cycle).toBe("월말");
  });
  it("rejects payment cycles outside the list", () => {
    expect(sanitizeCompanyProfilePatch({ payment_cycle: "3일" }, false).error).toBeTruthy();
  });
  it("hides admin section and admin values from operators", () => {
    expect(visibleCompanyProfileSections(false).some((section) => section.id === "admin")).toBe(false);
    expect(redactCompanyProfile({ admin_memo: "x", main_phone: "1" }, false)).toEqual({ main_phone: "1" });
  });
  it("counts 12 accuracy fields", () => {
    expect(companyProfileProgress({ main_phone: "1", business_address: "", payment_cycle: "협의" })).toEqual({ filled: 2, total: 12 });
  });
});

describe("owner can edit locked business fields (11/3 feedback)", () => {
  it("accepts locked fields when canEditLocked but still hides admin-only", () => {
    const { patch } = sanitizeCompanyProfilePatch({ owner_name: "대표", settlement_bank: "KB국민은행", grade: "A" }, false, true);
    expect(patch).toEqual({ owner_name: "대표", settlement_bank: "KB국민은행" });
  });
});

describe("결제 탭 저장 (12/14 대표 제보)", () => {
  it("DB가 돌려준 초 단위 시간(18:00:00)이 있어도 저장이 막히지 않고 18:00으로 저장한다", () => {
    const { patch, error } = sanitizeCompanyProfilePatch({ next_day_cutoff_time: "18:00:00" }, false, true);
    expect(error).toBeUndefined();
    expect(patch.next_day_cutoff_time).toBe("18:00");
  });
  it("결제 주기는 선결제·7일·15일·월말, 예전 값(협의)도 그대로 저장된다", () => {
    expect(PAYMENT_CYCLE_OPTIONS).toEqual(["선결제", "7일", "15일", "월말"]);
    expect(sanitizeCompanyProfilePatch({ payment_cycle: "협의" }, false, true).error).toBeUndefined();
    expect(sanitizeCompanyProfilePatch({ payment_cycle: "3일" }, false, true).error).toBeTruthy();
  });
  it("은행을 고르면 계좌번호에 하이픈을 넣고, 규칙이 없으면 숫자만 둔다", () => {
    expect(formatSettlementAccount("KB국민은행", "12345612123456")).toBe("123456-12-123456");
    expect(formatSettlementAccount("카카오뱅크", "3333-01-1234567")).toBe("3333-01-1234567");
    expect(formatSettlementAccount("기타", "1234-5678")).toBe("12345678");
    const { patch } = sanitizeCompanyProfilePatch({ settlement_bank: "신한은행", settlement_account_number: "110123456789" }, false, true);
    expect(patch.settlement_account_number).toBe("110-123-456789");
    expect(sanitizeCompanyProfilePatch({ settlement_bank: "없는은행" }, false, true).error).toBeTruthy();
  });

  it("처음 계좌를 넣으면 매장에 보이기를 켜고, 저장된 보이기/숨김 값은 그대로 둔다(12/20 대표)", () => {
    const form = readFileSync("components/company-profile-form.tsx", "utf8");
    expect(form).toContain('if (!String(value ?? "") && next && showAccountUnset) onChangeExtra("show_settlement_account_to_stores", true);');
    expect(sanitizeCompanyProfilePatch({ settlement_account_number: "123456", show_settlement_account_to_stores: false }, false, true).patch)
      .toMatchObject({ settlement_account_number: "123456", show_settlement_account_to_stores: false });
    expect(sanitizeCompanyProfilePatch({ settlement_account_number: "123456", show_settlement_account_to_stores: true }, false, true).patch)
      .toMatchObject({ settlement_account_number: "123456", show_settlement_account_to_stores: true });
  });
});
