import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import files from "../tests/e2e/layout-ci-files.mjs";

const selected = ["tests/e2e/layout.spec.ts", ...files];
if (new Set(selected).size !== selected.length) throw new Error("Duplicate layout CI test");
for (const file of selected) if (!existsSync(file)) throw new Error(`Missing layout CI test: ${file}`);
const history = "기록에서 필터 밖 방문처 안내 후 같은 대상 다시 열기";
const args = process.argv.slice(2);
function run(specs, options, env) {
  const result = spawnSync(process.execPath, ["node_modules/@playwright/test/cli.js", "test", ...specs, ...options, ...args], { stdio: "inherit", env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const isolated = process.env.CI_LAYOUT_FIXTURES === "enabled" && process.env.VERCEL_ENV !== "production";
if (isolated) {
  run(["tests/e2e/layout.spec.ts"], ["--grep", history, "--output=test-results/history"], {
    ...process.env, FEATURE_MOBILE_SHELL_V2_COMPANY_IDS: "00000000-0000-4000-8000-000000000001",
  });
}
run(selected, isolated ? ["--grep-invert", history] : [], process.env);
