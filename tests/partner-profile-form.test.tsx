import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PartnerProfileForm } from "../components/partners/partner-profile-form";

const value = {
  displayName: "합성 거래처",
  businessNumber: "1234567890",
  contacts: [{ role: "담당자", name: "합성 담당", phone: "01000000000", isPrimary: true }]
};

it("CX-166 SQL 적용 전에는 기존 연락처 한 개를 표시하고 저장 경로를 숨긴다", () => {
  const html = renderToStaticMarkup(<PartnerProfileForm value={value} />);
  expect(html).toContain("합성 담당");
  expect(html).toContain("현재 등록된 정보만 표시합니다.");
  expect(html).not.toContain('type="submit"');
  expect(html).not.toContain("행 추가");
});

it("스키마와 저장 경로가 모두 준비된 뒤에만 연락처 추가와 저장을 연다", () => {
  const html = renderToStaticMarkup(<PartnerProfileForm onSave={vi.fn()} schemaReady value={value} />);
  expect(html).toContain("행 추가");
  expect(html).toContain('type="submit"');
});

it("연락처 구분별 전화 이름과 공통 하이픈 형식을 표시한다", () => {
  const html = renderToStaticMarkup(<PartnerProfileForm onSave={vi.fn()} schemaReady value={{
    ...value,
    contacts: [
      { role: "매장", name: "합성 매장", phone: "0212345678", isPrimary: false },
      { role: "대표", name: "합성 대표", phone: "01012345678", isPrimary: true },
      { role: "직원", name: "합성 직원", phone: "0701234567", isPrimary: false }
    ]
  }} />);
  expect(html).toContain("매장 전화");
  expect(html).toContain("대표 휴대전화");
  expect(html).toContain("직원 휴대전화");
  expect(html).toContain('value="02-1234-5678"');
  expect(html).toContain('value="010-1234-5678"');
  expect(html).toContain('value="070-123-4567"');
});

it("SQL 전 매입처는 기존 칸 저장만 열고 신규 연락처 동작은 숨긴다", () => {
  const html = renderToStaticMarkup(<PartnerProfileForm legacySupplierSave onSave={vi.fn()} value={value} />);
  expect(html).toContain('type="submit"');
  expect(html).toContain("기존 기본정보만 저장할 수 있습니다.");
  expect(html).not.toContain("행 추가");
  expect(html).not.toContain("연락처 메모");
  expect(html).toContain("계산서 받을 이메일");
  expect(html).toContain(">주소<");
  expect(html).toContain(">상세주소<");
  expect(html).not.toContain('value="합성 거래처" disabled=""');
  expect(html).toContain("거래 상태");
  expect(html).toContain("거래 중");
  expect(html).toContain("중지");
});

it("SQL 전 매출처는 기존 대표 연락처 저장만 열고 거래 종료 상태를 읽기 전용으로 표시한다", () => {
  const html = renderToStaticMarkup(<PartnerProfileForm legacyCustomerSave onSave={vi.fn()} value={{ ...value, address: "합성 주소", isActive: false }} />);
  expect(html).toContain('type="submit"');
  expect(html).toContain('value="합성 주소"');
  expect(html).not.toContain("행 추가");
  expect(html).not.toContain("연락처 메모");
  expect(html).toContain("계산서 받을 이메일");
  expect(html).toContain("거래 상태");
  expect(html).toContain('value="inactive" selected=""');
  expect(html).toContain('<select class="maju-input w-full" disabled=""');
});
