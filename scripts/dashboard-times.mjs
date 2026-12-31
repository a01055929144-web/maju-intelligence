// 사용: node scripts/dashboard-times.mjs < 격리-서버.log
import { createInterface } from "node:readline";

const screens = new Map([
  ["home", "홈"], ["map", "지도"], ["leads", "리드"], ["course", "코스"],
  ["history", "이력"], ["customers", "거래처"]
]);
const groups = new Map();
const queries = new Map();
const duration = value => Number.isFinite(value) && value >= 0;

for await (const line of createInterface({ input: process.stdin })) {
  const start = line.indexOf("[performance] ");
  if (start < 0) continue;
  let row;
  try {
    row = JSON.parse(line.slice(start + "[performance] ".length));
  } catch {
    continue;
  }
  if (row?.route !== "/dashboard" || row.status !== "ok" || !duration(row.timings?.total)) continue;
  const t = row.timings;
  const screen = row.screen ?? (duration(t.db_home_parallel_total) ? "home" : undefined);
  if (!screens.has(screen)) continue;
  const parallel = screen === "home" ? t.db_home_parallel_total : t.db_parallel_total;
  if (!duration(parallel)) continue;
  const label = screens.get(screen);
  if (!groups.has(label)) groups.set(label, []);
  groups.get(label).push({ total: t.total, parallel });
  for (const [key, value] of Object.entries(t)) {
    if (!/^db_(home_(company|leads|ledger|route|tasks|profile|events|purchase)|company|route_plan|map_customers|churn_risk|vehicle_fuel|staff_locations|staff_invitations|vehicle_master|route_units|route_order_projection)$/.test(key) || !duration(value)) continue;
    const name = label + " · " + key;
    if (!queries.has(name)) queries.set(name, []);
    queries.get(name).push(value);
  }
}

function p95(values) {
  return values.sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1];
}

console.log("| 화면 | 표본 | 서버 p95(ms) | 병렬 DB p95(ms) | DB 5초 이상 |");
console.log("|---|---:|---:|---:|---:|");
for (const label of screens.values()) {
  const items = groups.get(label) || [];
  console.log("|", label, "|", items.length, "|", p95(items.map(i => i.total)) ?? "—", "|",
    p95(items.map(i => i.parallel)) ?? "—", "|", items.filter(i => i.parallel >= 5000).length, "|");
}
console.log("개별 조회 p95 상위 3곳 (병렬 합계 제외)");
const ranked = Array.from(queries, ([name, values]) => ({ name, ms: p95(values), count: values.length }));
for (const item of ranked.sort((a, b) => b.ms - a.ms).slice(0, 3)) {
  console.log(item.name, item.ms, "ms", item.count, "회");
}
if (!queries.size) console.log("개별 조회 표본 없음");
