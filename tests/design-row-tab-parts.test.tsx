import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ListRowButton } from "../components/ui/list-row-button";
import { TabButton, tabButtonClass } from "../components/ui/tab-button";
import { Tabs } from "../components/ui/tabs";

describe("공용 목록 줄 버튼·탭 버튼(12/8 대표 결정)", () => {
  it("목록 줄은 가로 배치·왼쪽 정렬·최소 44px, 골라진 줄은 aria-current", () => {
    const html = renderToStaticMarkup(<ListRowButton selected>합성 매장</ListRowButton>);
    expect(html).toContain('aria-current="true"');
    expect(html).toMatch(/class="[^"]*\bflex\b[^"]*\bmin-h-11\b[^"]*\btext-left\b/);
    expect(html).toContain("bg-teal-50");
    expect(renderToStaticMarkup(<ListRowButton>합성</ListRowButton>)).not.toContain("aria-current");
    expect(renderToStaticMarkup(<ListRowButton bordered>합성</ListRowButton>)).toContain("border-slate-200");
  });

  it("탭 버튼은 role=tab + aria-selected, 휴대폰 44px, 세 가지 모양만", () => {
    const html = renderToStaticMarkup(<TabButton selected>목록</TabButton>);
    expect(html).toContain('role="tab"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain("h-11");
    expect(tabButtonClass({ selected: true, variant: "segment" })).toContain("bg-white");
    expect(tabButtonClass({ selected: true, variant: "chip" })).toContain("rounded-full");
    expect(renderToStaticMarkup(<TabButton role="button" selected>섹션</TabButton>)).toContain('aria-pressed="true"');
  });

  it("Tabs는 TabButton으로 그린다(모양 한 곳)", () => {
    const html = renderToStaticMarkup(<Tabs ariaLabel="합성" items={[{ id: "a", label: "가" }, { id: "b", label: "나" }]} onChange={() => undefined} value="a" />);
    expect(html.match(/role="tab"/g)).toHaveLength(2);
    expect(html).toContain("border-teal-700");
  });
});
