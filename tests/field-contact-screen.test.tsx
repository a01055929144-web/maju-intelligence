import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ContactEntryPanel } from "@/app/mobile/field/contact-entry-panel";

it("shows the contact steps, optional card and phone, and a disabled save until a photo is chosen", () => {
  const html = renderToStaticMarkup(<ContactEntryPanel companyId="synthetic-company" userId="synthetic-user" leadId="00000000-0000-4000-8000-000000000001" store={null} targetName="합성 매장" holidays={[]} />);
  for (const label of ["합성 매장 현장 컨택", "매장·자료 사진", "명함 사진(선택)", "준 자료", "만난 사람", "전단지", "단가표", "견적서", "샘플", "키맨", "부재", "메모(선택)", "휴대폰 번호(선택)", "위치 확인 필요"]) expect(html).toContain(label);
  expect(html).toMatch(/<button[^>]*disabled=""[^>]*>저장<\/button>/);
  expect(html).not.toContain("관심도");
});

it("offers the lead list when no lead is selected", () => {
  const html = renderToStaticMarkup(<ContactEntryPanel companyId="synthetic-company" userId="synthetic-user" holidays={[]} />);
  expect(html).toContain("리드 목록 열기");
  expect(html).not.toContain("휴대폰 번호");
});
