import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const checker = path.resolve("scripts/check-api-auth-boundaries.mjs");
const source = readFileSync(checker, "utf8");
const route = readFileSync("app/api/cron/order-push/route.ts", "utf8");
const root = mkdtempSync(path.join(tmpdir(), "maju-push-auth-"));
const writeRoute = (name: string, text: string) => {
  const file = path.join(root, "app/api", name);
  mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text);
};
beforeAll(() => {
  const publicMap = source.slice(source.indexOf("const publicRoutes"), source.indexOf("const sessionGuardPatterns"));
  for (const match of publicMap.matchAll(/\["([^"]+\/route\.ts)"/g)) writeRoute(match[1], "// Explicit public-route fixture");
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

it.each([
  ["dedicated guard", route, true],
  ["shared-key fallback", route.replace("process.env.ORDER_PUSH_CRON_SECRET", "process.env.ORDER_PUSH_CRON_SECRET || process.env.CRON_SECRET"), false],
  ["missing fail-closed", route.replace("if (!secret) return", "if (false) return"), false],
  ["missing Bearer verification", route.replace('request.headers.get("authorization")', 'request.headers.get("other")'), false],
  ["shared-key only", route.replace("process.env.ORDER_PUSH_CRON_SECRET", "process.env.CRON_SECRET"), false],
] as const)("checks the order-push boundary: %s", (_name, text, accepted) => {
  writeRoute("cron/order-push/route.ts", text);
  const run = spawnSync(process.execPath, [checker], { cwd: root, encoding: "utf8" });
  expect(run.status, run.stdout + run.stderr).toBe(accepted ? 0 : 1);
});
it("does not authorize another route merely using the dedicated key", () => {
  writeRoute("cron/order-push/route.ts", route);
  writeRoute("cron/unrelated/route.ts", route);
  const run = spawnSync(process.execPath, [checker], { cwd: root, encoding: "utf8" });
  expect(run.status).toBe(1); expect(run.stderr).toContain("cron/unrelated/route.ts");
});