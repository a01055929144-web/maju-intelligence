import { describe, expect, it } from "vitest";
// @ts-expect-error — 순수 JS 검사 스크립트(타입 없음)
import { countViolations } from "../scripts/check-design-rules.mjs";

describe("디자인 규칙 자동 검사", () => {
  it("12px 미만 임의 글자만 센다", () => {
    expect(countViolations('<p className="text-[11px] text-[13px] text-[10.5px] text-xs" />')).toEqual({ "small-text": 2 });
  });

  it("쓰지 않는 색 계열·큰 모서리를 센다", () => {
    expect(countViolations('<div className="bg-blue-700 text-slate-600 border-gray-200 rounded-xl rounded-t-2xl rounded-lg" />')).toEqual({ "banned-color": 2, "large-radius": 2 });
  });

  it("색 코드는 세고 HTML 엔티티·id 링크는 세지 않는다", () => {
    expect(countViolations('const a = "#0f8f80"; const b = "#fff"; const c = "&#123;"; <a href="#top" />')).toEqual({ "hex-color": 2 });
  });

  it("직접 만든 버튼·표를 센다", () => {
    expect(countViolations("<button type=\"button\" /><Button /><table><tbody /></table>")).toEqual({ "raw-button": 1, "raw-table": 1 });
  });

  it("옛 공용 CSS(maju-button-*) 버튼은 onClick 화살표 함수가 앞에 있어도 세지 않는다", () => {
    expect(countViolations('<button onClick={() => go()} className="maju-button-primary" type="button" />')).toEqual({});
  });

  it("사유가 붙은 바로 다음 미리보기 표만 제외한다", () => {
    expect(countViolations("{/* design-exception: document-table 엑셀 원본 확인 */}\n<table />\n<table />")).toEqual({ "raw-table": 1 });
    expect(countViolations("{/* design-exception: document-table */}\n<table />")).toEqual({ "raw-table": 1 });
    expect(countViolations("{/* design-exception: document-table 엑셀 원본 확인 */}\n<div />\n<table />")).toEqual({ "raw-table": 1 });
  });

  it("허용 값은 0건", () => {
    expect(countViolations('<Button className="h-10 rounded-md bg-teal-700 text-sm" /><span className="bg-emerald-50 text-amber-800 border-rose-200 rounded-full" />')).toEqual({});
  });
});
