import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import files from "../tests/e2e/layout-ci-files.mjs";

const selected = ["tests/e2e/layout.spec.ts", ...files];
if (new Set(selected).size !== selected.length) throw new Error("Duplicate layout CI test");
for (const file of selected) if (!existsSync(file)) throw new Error(`Missing layout CI test: ${file}`);
// /mobile/history requires the new shell in the isolated layout server.
if (process.env.CI_LAYOUT_FIXTURES === "enabled" && process.env.VERCEL_ENV !== "production") {
  process.env.FEATURE_MOBILE_SHELL_V2 = "true";
}
const result = spawnSync(process.execPath, ["node_modules/@playwright/test/cli.js", "test", ...selected, ...process.argv.slice(2)], { stdio: "inherit" });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
