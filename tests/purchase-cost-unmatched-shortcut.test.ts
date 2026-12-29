import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("components/purchase-cost-workspace.tsx", "utf8");

describe("매입가 미연결 원본 행 바로가기", () => {
  it("미연결 원본만 연결 입력을 열고 같은 rowNumber 입력 행에 초점을 둔다", () => {
    expect(source).toContain('unmatched.some(row => row.rowId === String(line.rowNumber)) ? <div className="flex flex-wrap gap-1"><button aria-label=');
    expect(source).toContain("openUnmatchedRow(line.rowNumber)");
    expect(source).toContain("data-unmatched-row-id={row.rowId}");
    expect(source).toContain("data-unmatched-name");
  });
});
