import { expect, it } from "vitest";
import { adminInquiryPreview } from "@/application/admin/inquiry-preview";

const row = {
  id: "synthetic-inquiry", companyId: "synthetic-company", company: "합성 유통사",
  store: "합성 매장", interest: "배송", status: "신규", elapsed: 0, phone: "000-****-0000",
};

it.each([["신규", "new"], ["연락함", "in_progress"], ["종료", "done"]])("%s 문의의 회사와 가린 번호만 표시한다", (status, stage) => {
  const input = { ...row, status, memo: "내부 전용", contact: "비공개" };
  expect(adminInquiryPreview(input)).toEqual({ ...row, status, stage });
});

it("원문과 표시 필드에 섞인 전화번호를 관리자에게 전달하지 않는다", () => {
  const phone = "0".repeat(11);
  const input = { ...row, company: "합성 " + phone, store: phone, interest: "문의 " + phone, phone };
  const result = adminInquiryPreview(input);
  expect(result.phone).toBe("번호 가림");
  expect(JSON.stringify(result)).not.toContain(phone);
  expect(input.phone).toBe(phone);
});

it("정의되지 않은 단계를 완료로 추정하지 않는다", () => {
  expect(() => adminInquiryPreview({ ...row, status: "미정" })).toThrow("문의 단계를 확인할 수 없습니다.");
});

it("회사명·매장명·관심 항목의 구분자가 섞인 번호와 가리지 않은 연락처를 제외한다", () => {
  const formatted = ["0".repeat(3), "0".repeat(4), "0".repeat(4)].join("-");
  const view = adminInquiryPreview({ ...row, company: "합성 " + formatted, store: formatted.replaceAll("-", " "),
    interest: "배송 " + formatted.replaceAll("-", "."), phone: formatted });
  expect(view.company).toBe("합성 번호 가림");
  expect(view.store).toBe("번호 가림");
  expect(view.interest).toBe("배송 번호 가림");
  expect(view.phone).toBe("번호 가림");
  expect(view).not.toHaveProperty("contactVisible", true);
});
