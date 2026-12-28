import { describe, expect, it } from "vitest";
import { customerMasterFields } from "@/lib/sample-data";
import {
  CUSTOMER_UPLOAD_REQUIRED_HEADERS,
  CUSTOMER_UPLOAD_STANDARD_FIELDS,
  CUSTOMER_UPLOAD_STANDARD_HEADERS,
} from "@/domains/customer/customer-upload-standard";

const normalize = (value: string) => value.toLowerCase().replace(/\s/g, "");

describe("거래처 표준 업로드 양식", () => {
  it("합의한 머리행과 필수값 네 개를 그대로 제공한다", () => {
    expect(CUSTOMER_UPLOAD_STANDARD_HEADERS).toEqual([
      "거래처명", "사업자등록번호", "대표자명", "배송주소", "연락처",
      "이메일", "개업일", "지역", "업종", "기존배송거리km",
    ]);
    expect(CUSTOMER_UPLOAD_REQUIRED_HEADERS).toEqual(["거래처명", "사업자등록번호", "대표자명", "배송주소"]);
  });

  it("기존 열 선택기가 표준 머리행을 모두 인식한다", () => {
    for (const standard of CUSTOMER_UPLOAD_STANDARD_FIELDS) {
      const current = customerMasterFields.find((field) => field.key === standard.key);
      expect(current, standard.key).toBeDefined();
      expect(
        current!.aliases.some((alias) => normalize(standard.label).includes(normalize(alias)) || normalize(alias).includes(normalize(standard.label))),
        `${standard.label} 별칭`,
      ).toBe(true);
      expect(Boolean(current!.required), `${standard.label} 필수 여부`).toBe(standard.required);
    }
  });
});

