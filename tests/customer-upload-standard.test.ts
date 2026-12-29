import { describe, expect, it } from "vitest";
import { customerMasterFields } from "@/lib/sample-data";
import {
  CUSTOMER_UPLOAD_ERROR_GUIDANCE,
  CUSTOMER_UPLOAD_REQUIRED_HEADERS,
  CUSTOMER_UPLOAD_STANDARD_FIELDS,
  CUSTOMER_UPLOAD_STANDARD_HEADERS,
} from "@/domains/customer/customer-upload-standard";

const normalize = (value: string) => value.toLowerCase().replace(/\s/g, "");

describe("거래처 표준 업로드 양식", () => {
  it("합의한 머리행과 필수값 네 개를 그대로 제공한다", () => {
    expect(CUSTOMER_UPLOAD_STANDARD_HEADERS).toEqual([
      "거래처명", "사업자등록번호", "대표자명", "배송주소", "연락처",
      "이메일", "개업일", "지역", "업종", "기존배송거리km", "메모", "출입 비밀번호",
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

  it("거래처에 해당하는 표준 오류 문구를 그대로 제공한다", () => {
    expect(CUSTOMER_UPLOAD_ERROR_GUIDANCE.map(({ template }) => template)).toContain(
      "필수 열을 연결해 주세요: {표준 필드 목록}.",
    );
    expect(CUSTOMER_UPLOAD_ERROR_GUIDANCE.map(({ template }) => template)).toContain(
      "원본 열 '{원본 머리글}'을 여러 항목에 연결했습니다. 한 항목만 남겨 주세요.",
    );
    expect(CUSTOMER_UPLOAD_ERROR_GUIDANCE.map(({ template }) => template)).toContain(
      "원본 {행}행 · 배송주소 · 거래처에서 주소를 먼저 확인해 주세요.",
    );
    expect(CUSTOMER_UPLOAD_ERROR_GUIDANCE.every(({ example }) => !/[{}]/.test(example))).toBe(true);
  });
});

