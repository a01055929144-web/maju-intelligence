import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import cases from "../tests/sql/pg17-ci-cases.mjs";

const names = new Set();
for (const testCase of cases) {
  if (!testCase.name || names.has(testCase.name)) throw new Error(`Invalid or duplicate PG17 case: ${testCase.name}`);
  names.add(testCase.name);
}
if (process.argv.includes("--list")) {
  for (const testCase of cases) console.log(testCase.name);
  console.log(`Total: ${cases.length} PostgreSQL 17 cases`);
  process.exit(0);
}

for (const testCase of cases) {
  console.log(`::group::${testCase.name}`);
  const result = spawnSync("bash", ["--noprofile", "--norc", "-e", "-o", "pipefail", "-c", testCase.script], {
    cwd: resolve(testCase.cwd),
    env: { ...process.env, ...testCase.env },
    stdio: "inherit"
  });
  console.log("::endgroup::");
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
