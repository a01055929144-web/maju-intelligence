import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createLatestRequestController, isCurrentRequestScope } from "../hooks/use-latest-request";

// 훅 자체는 AbortController 한 줄 규칙: 새로 시작하면 이전 signal이 aborted. 렌더 없이 같은 로직을 검증하고, 지도 로더가 실제로 signal을 쓰는지 소스로 확인한다.
it("a new request aborts the previous one", () => {
  const controller = createLatestRequestController();
  const first = controller.begin();
  const second = controller.begin();
  expect(first.aborted).toBe(true);
  expect(second.aborted).toBe(false);
});

it("map lead loaders pass the signal and drop stale responses", () => {
  const source = readFileSync("components/sales-route-map-workspace.tsx", "utf8");
  expect(source).toContain("const signal = beginAllLeadsRequest()");
  expect(source).toContain("const signal = beginLeadSearchRequest()");
  expect(source).toContain("{ cache: \"no-store\", signal }");
  expect(source).toContain("const signal = beginRadiusRequest()");
  expect(source.match(/if \(signal\.aborted\) return;/g)?.length).toBeGreaterThanOrEqual(3);
  expect(readFileSync("hooks/use-latest-request.ts", "utf8")).toContain("current?.abort()");
});

it("global lead search stays active and unfiltered while the map layer changes", () => {
  const source = readFileSync("components/sales-route-map-workspace.tsx", "utf8");
  const searchLoader = source.slice(source.indexOf("if (query.trim().length < 2)"), source.indexOf("// 지도 위 리드 카드"));
  expect(searchLoader).toContain('mapStatus: "active"');
  expect(searchLoader).not.toContain("mapIndustry");
  expect(source).toContain("return allLeadsForSearch");
  expect(source).toContain("allLeadsForSearch.find((lead) => lead.id === previewLeadId)");
});

it("global lead search caches only a successful response and releases failed requests for retry", () => {
  const source = readFileSync("components/sales-route-map-workspace.tsx", "utf8");
  const loader = source.slice(source.indexOf("async function loadAllLeadsForSearch"), source.indexOf("const handleMapSalesAreaSnapshot"));
  expect(loader.indexOf("isCurrentRequestScope(signal, requestKey, leadSearchScopeRef.current)")).toBeLessThan(loader.indexOf("setLeadSearchRequestKey(requestKey)"));
  expect(loader).toContain("if (leadSearchLoadingSignalRef.current === signal)");
  expect(source).toContain("requestKey !== leadSearchLoadingKeyRef.current");
});

it("A cache hit aborts a pending B response before it can replace A", async () => {
  const controller = createLatestRequestController();
  let currentScope = "A";
  const cachedScope = "A";
  const applied: string[] = [];
  let resolveB!: (value: string) => void;
  const deferredB = new Promise<string>((resolve) => { resolveB = resolve; });

  currentScope = "B";
  const signalB = controller.begin();
  const pendingB = deferredB.then((value) => {
    if (isCurrentRequestScope(signalB, "B", currentScope)) applied.push(value);
  });

  currentScope = "A";
  if (currentScope === cachedScope) controller.begin();
  resolveB("late B");
  await pendingB;

  expect(signalB.aborted).toBe(true);
  expect(applied).toEqual([]);
});

it("an aborted B1 cleanup cannot clear a later B2 owner with the same scope", () => {
  const controller = createLatestRequestController();
  const signalB1 = controller.begin();
  controller.begin(); // cached A re-entry aborts B1
  const signalB2 = controller.begin();
  let loadingOwner: AbortSignal | null = signalB2;

  if (loadingOwner === signalB1) loadingOwner = null; // B1 finally

  expect(signalB1.aborted).toBe(true);
  expect(loadingOwner).toBe(signalB2);
  expect(signalB2.aborted).toBe(false);
});
