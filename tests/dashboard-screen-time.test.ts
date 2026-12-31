import { execFileSync } from "node:child_process";
import { expect, it, vi } from "vitest";
import { RequestTiming } from "../lib/performance-timing";

it("같은 경로에서 홈과 지도 구분, 병렬 합계와 리다이렉트 제외, 상위 세 곳만 출력", () => {
  const record = (screen: string, timings: Record<string, number>, status = "ok") =>
    "[performance] " + JSON.stringify({ screen, route: "/dashboard", status, timings, actor: "fixture-private" });
  const input = [
    record("home", { total: 5200, db_home_parallel_total: 5000, db_home_leads: 4900, db_home_tasks: 12 }),
    record("map", { total: 4100, db_parallel_total: 3900, db_map_customers: 3830, db_route_plan: 1210, db_fixture_private: 9000 }),
    record("map", { total: 9999, db_parallel_total: 8888 }, "redirect"),
    "[performance] invalid"
  ].join("\n");
  const result = execFileSync(process.execPath, ["scripts/dashboard-times.mjs"], { input, encoding: "utf8" });
  expect(result).toContain("| 홈 | 1 | 5200 | 5000 | 1 |");
  expect(result).toContain("| 지도 | 1 | 4100 | 3900 | 0 |");
  expect(result.match(/db_\w+/g)).toEqual(["db_home_leads", "db_map_customers", "db_route_plan"]);
  expect(result).not.toContain("private");
});

it("화면명은 서버 로그에만 추가하고 기존 헤더와 호출 형식은 유지한다", () => {
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  try {
    const timing = new RequestTiming();
    timing.log("/dashboard", "ok", "home");
    timing.log("/dashboard", "redirect");
    expect(JSON.parse(log.mock.calls[0][1])).toMatchObject({ screen: "home", route: "/dashboard" });
    expect(JSON.parse(log.mock.calls[1][1])).not.toHaveProperty("screen");
    expect(timing.toServerTimingHeader()).toMatch(/^total;dur=/);
  } finally {
    log.mockRestore();
  }
});
