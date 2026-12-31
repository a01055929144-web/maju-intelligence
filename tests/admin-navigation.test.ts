import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// 12/31 관리자 리뉴얼 1단계: 매장 · 고객사 · 마주 · 설정 묶음, 메뉴마다 active 키가 겹치지 않음.
describe("admin navigation groups", () => {
  const source = readFileSync("components/admin-app-shell.tsx", "utf8");
  it("groups menus by 매장 · 고객사 · 마주 · 설정", () => {
    const groups = Array.from(source.matchAll(/label: "([^"]+)",\s*items/g)).map(m => m[1]);
    expect(groups).toEqual(["홈", "매장", "고객사", "마주", "설정"]);
    for (const label of ["매장 관리", "점주 관리", "유통사 관리", "제휴업체", "영업"]) expect(source).toContain(`label: "${label}"`);
  });
  it("gives every menu its own active key", () => {
    const keys = Array.from(source.matchAll(/active: "([a-zA-Z]+)"/g)).map(m => m[1]);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
