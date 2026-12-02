import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { VisitHistoryList } from "@/app/mobile/field/visit-history";

it("shows same-company visit badges without names, phone numbers or memo", () => {
  const rows = [{ id: "synthetic-1", kind: "visit", capturedAt: "2026-12-02T02:00:00Z", countsAsVisit: true, photoCount: 1,
    name: "합성 이름", phone: "01000000000", memo: "합성 메모" },
  { id: "synthetic-2", kind: "flyer", capturedAt: "2026-12-02T03:00:00Z", countsAsVisit: false, photoCount: 0 }];
  const html = renderToStaticMarkup(<VisitHistoryList records={rows} />);
  for (const label of ["방문", "전단지", "방문 인정", "방문 미인정", "사진 1장", "사진 0장"]) expect(html).toContain(label);
  for (const privateValue of ["합성 이름", "01000000000", "합성 메모"]) expect(html).not.toContain(privateValue);
  expect(renderToStaticMarkup(<VisitHistoryList records={[]} />)).toContain("아직 현장 기록이 없습니다.");
});
