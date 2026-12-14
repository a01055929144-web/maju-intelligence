import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// 2026-12-15 대표: "리드 필터·지도 필터를 고정해놓으면 계속 고정돼야 하는데 풀린다".
it("리드 필터는 탭을 닫아도 남는 localStorage에 저장한다", () => {
  const view = readFileSync("components/permit-leads-view.tsx", "utf8");
  expect(view).toContain("window.localStorage.setItem(");
  expect(view).toContain("window.localStorage.getItem(storageKey) || window.sessionStorage.getItem(storageKey)");
});

it("지도 리드 필터를 저장하고 다시 열 때 되살리며, 첫 렌더 기본값으로 덮어쓰지 않는다", () => {
  const hook = readFileSync("components/map/use-map-filters.ts", "utf8");
  expect(hook).toContain('"maju:map-lead-filters:v1"');
  expect(hook).toContain("skipFirstMapFilterSave.current = true");
  expect(hook).toContain("window.localStorage.setItem(MAP_FILTER_STORAGE_KEY");
});
