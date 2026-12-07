import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }), usePathname: () => "/revenue/contacts", useSearchParams: () => new URLSearchParams() }));

import { SalesContactsTable } from "../components/sales-contacts-table";

const base = { leadId: "lead-1", businessName: "합성 매장", address: "합성 주소", leadStatus: "재연락 예정", collateralTypes: [], createdAt: "2026-11-24T01:24:00Z" };

describe("영업 컨택 원장 표", () => {
  const html = renderToStaticMarkup(<SalesContactsTable companyQuery="companyId=c-1" customerLedgerHref="/customers/data" today="2026-12-08" items={[
    { ...base, id: "a-1", actionType: "visit", result: "단가표 전달" },
    { ...base, id: "a-2", actionType: "status", result: "견적 발송" }
  ]} />);

  it("상호명은 매장 상세로, 지도 링크는 지도 위치로 간다(관리자 미리보기 회사 범위 유지)", () => {
    expect(html).toContain('href="/leads/lead-1?companyId=c-1"');
    expect(html).toContain('href="/leads?type=permit&amp;lead=lead-1&amp;companyId=c-1"');
    expect(html).toContain('aria-label="리드 상태 바꾸기"');
  });

  it("같은 매장 기록이 여러 건이면 건수를 보여주고, 상태 변경 기록은 한글로 표시한다", () => {
    expect(html).toContain("이 매장 기록 2건");
    expect(html).toContain("상태 변경");
    expect(html).toContain("방문");
    expect(html).not.toMatch(/>status</);
  });
});

describe("표 안 상태 바꾸기", () => {
  it("저장 전에 확인 창을 띄우고 기존 리드 기록 API만 쓴다(거절·제외는 사유 저장 단계가 확인)", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("components/contact-lead-stage-control.tsx", "utf8");
    expect(source).toContain("useConfirm()");
    expect(source).toContain("/api/leads/permits/${encodeURIComponent(leadId)}/action");
    expect(source).toContain("LEAD_STAGE_REASONS");
    expect(source).toContain("router.refresh()");
  });
});
